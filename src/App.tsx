import { useEffect, useState, useCallback, useRef, useMemo, Suspense, lazy } from "react";
import { useAuth } from "./hooks/useAuth";
import { useDrive, useDriveBootVerify } from "./hooks/useDrive";
import { useFiles } from "./hooks/useFiles";
import { VaultSyncBanner } from "./components/auth/StartupStatusView";
import { PreAuthScreen } from "./components/auth/PreAuthScreen";
import { LoadingScreen } from "./components/layout/LoadingScreen";
import { handleStreamRequest, normalizeRenamedFileName } from "./lib/downloader";
import { loadFilePreviewUrl, useSsoVaultBootAndSync } from "./lib/previewSetup";
import { useTheme } from "./hooks/useTheme";
import { useJoinUpdateChannel } from "./hooks/useJoinUpdateChannel";
import type { DriveFile, TopicFolder, GothwadSsoUser, GothwadAccountItem } from "./types";
import { ensureBotIsAdmin, DEFAULT_WORKER_URL, BOT_USERNAME } from "./lib/bot";
import { getCurrentAuthuser, getShareIdFromUrl, unlinkDriveVault } from "./lib/bansifySso";
import { DriveShell } from "./components/design/DriveShell";
import { UploadFab } from "./components/design/UploadFab";
import { resolveUploadTargetFolder, useShellUpload } from "./hooks/useShellUpload";
import { useShellNav } from "./hooks/useShellNav";
import { useSsoSessionActions } from "./hooks/useSsoSessionActions";

const Dashboard = lazy(() => import("./components/drive/Dashboard").then((m) => ({ default: m.Dashboard })));
const AppModals = lazy(() => import("./components/drive/AppModals").then((m) => ({ default: m.AppModals })));

export default function App() {
  const { theme, setTheme } = useTheme();
  const {
    authState, connected, client, userProfile, accounts, activeAccountId,
    tryAutoConnect, connectWithSessionString, disconnectSessionForSwitch,
    getActiveSessionString, startAuth, submitOtp, submitPassword,
    beginAddAccount, switchAccount, removeAccount, logout, clearCache,
  } = useAuth();

  const {
    driveConfig, topics, syncing, syncStatus, hydrateCachedDrive, verifyOrRecoverDrive,
    initDrive, addFolder, removeFolder, renameFolder, filterTopics, resetDrive,
  } = useDrive();

  const [activeFolderId, setActiveFolderId] = useState<number | null>(null);
  const [toast, setToast] = useState<{ show: boolean; message: string; type: "success" | "error" | "info" }>({
    show: false, message: "", type: "info",
  });
  const toastTimeoutRef = useRef<number | null>(null);
  const triggerToast = useCallback((message: string, type: "success" | "error" | "info" = "info") => {
    if (toastTimeoutRef.current) window.clearTimeout(toastTimeoutRef.current);
    setToast({ show: true, message, type });
    toastTimeoutRef.current = window.setTimeout(() => setToast((t) => ({ ...t, show: false })), 4000);
  }, []);

  const {
    files, loadingFiles, uploads, downloadProgress, loadFiles, uploadFile,
    downloadFile, downloadFilesBatch, cancelUpload, cancelDownload, deleteFile,
    renameFile, filterFiles, indexing, indexAllFolders,
    getRecentFiles, getAllFiles, deleteFilesBatch, moveFilesBatch, copyFilesBatch,
    favouriteFiles, loadFavourites, toggleFavourite, resetFiles,
  } = useFiles({
    getTopicTitle: (id) => topics.find((t) => t.id === id)?.title,
    onRecoverDeletedDrive: (tgClient, failedConfig, topicTitle) =>
      verifyOrRecoverDrive(tgClient, { failedChatId: failedConfig.chatId, requiredTopicTitle: topicTitle }),
    onDriveRecoveredDuringOp: (nextTopicId) => {
      if (typeof nextTopicId === "number") setActiveFolderId((prev) => (prev !== null ? nextTopicId : prev));
      triggerToast("Previous Drive group was unavailable on Telegram. Created a new Drive group automatically.", "info");
    },
  });

  const [booting, setBooting] = useState(true);
  const [manualRelinkOpen, setManualRelinkOpen] = useState(false);
  const [shellSection, setShellSection] = useState<string>("my-drive");
  const [navOpen, setNavOpen] = useState(false);
  const [settingsSignal, setSettingsSignal] = useState<number>(0);
  const [createFolderSignal, setCreateFolderSignal] = useState<number>(0);
  const [authuser, setAuthuser] = useState<number>(() => getCurrentAuthuser());
  const [ssoUser, setSsoUser] = useState<GothwadSsoUser | null>(null);
  const [ssoAccounts, setSsoAccounts] = useState<GothwadAccountItem[]>([]);
  const [ssoActiveId, setSsoActiveId] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<DriveFile | null>(null);
  const [previewMoveCopyFile, setPreviewMoveCopyFile] = useState<DriveFile | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewProgress, setPreviewProgress] = useState<number | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewFileRef = useRef<DriveFile | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const previewRequestId = useRef(0);
  const previewAbortControllerRef = useRef<AbortController | null>(null);
  useEffect(() => { previewFileRef.current = previewFile; }, [previewFile]);
  useEffect(() => { previewUrlRef.current = previewUrl; }, [previewUrl]);
  const revokePreviewBlobUrl = useCallback(() => {
    if (previewUrlRef.current?.startsWith("blob:")) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
  }, []);

  const [fileSharingEnabled, setFileSharingEnabled] = useState<boolean>(() => localStorage.getItem("tg_file_sharing_enabled") === "true");
  const [workerUrl] = useState<string>(() => localStorage.getItem("tg_worker_url") || DEFAULT_WORKER_URL);
  const [sharingFile, setSharingFile] = useState<DriveFile | null>(null);
  const [receiveShareHash, setReceiveShareHash] = useState<string>(() => getShareIdFromUrl() || "");
  const [receiveShareOpen, setReceiveShareOpen] = useState<boolean>(() => Boolean(getShareIdFromUrl()));
  const [renameTarget, setRenameTarget] = useState<{ type: "file" | "folder"; file?: DriveFile; folder?: TopicFolder } | null>(null);

  const handleToggleFileSharing = async () => {
    const nextState = !fileSharingEnabled;
    setFileSharingEnabled(nextState);
    localStorage.setItem("tg_file_sharing_enabled", String(nextState));
    if (nextState) {
      if (client && driveConfig) {
        triggerToast(`Checking @${BOT_USERNAME} admin permissions...`, "info");
        const status = await ensureBotIsAdmin(client, driveConfig);
        triggerToast(status.message, status.success ? "success" : "error");
      } else {
        triggerToast("File sharing enabled. Bot will be auto-invited once connected.", "info");
      }
    } else {
      triggerToast("File sharing disabled.", "info");
    }
  };

  const [confirmState, setConfirmState] = useState<{
    show: boolean; title: string; message: string; onConfirm: () => void | Promise<void>;
  }>({ show: false, title: "", message: "", onConfirm: () => {} });

  const triggerConfirm = useCallback((title: string, message: string, onConfirm: () => void | Promise<void>) => {
    setConfirmState({
      show: true, title, message,
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, show: false }));
        await onConfirm();
      },
    });
  }, []);

  const { showJoinPrompt, joiningChannel, handleJoinUpdateChannel, handleSkipJoinChannel } =
    useJoinUpdateChannel(client, connected, userProfile, triggerToast);

  const storageLimitBytes = ssoUser?.storageLimitBytes ?? 15 * 1024 * 1024 * 1024;
  const { uploadInputRef, triggerUpload, handleUploadInput } = useShellUpload({
    client, driveConfig, activeFolderId, topics, uploadFile, triggerToast,
  });

  const { handleNavSelect } = useShellNav({ setShellSection, setActiveFolderId, setNavOpen });

  const allFilesList = getAllFiles();
  const totalBytesUsed = useMemo(() => allFilesList.reduce((acc, item) => acc + (item.size || 0), 0), [allFilesList]);

  const {
    startupState, vaultSyncState, retryStartup, retryVaultSave,
    importLegacySessionToVault, exportLegacySessionBackup, forceResetCorruptVaultAndRelink,
  } = useSsoVaultBootAndSync({
    connected, ssoUser, userProfile, driveConfig, topics,
    filesCount: allFilesList.length, storageUsedBytes: totalBytesUsed,
    authuser, setAuthuser, setSsoUser, setSsoAccounts, setSsoActiveId, setBooting,
    hydrateCachedDrive, tryAutoConnect, connectWithSessionString, getActiveSessionString,
  });

  useEffect(() => {
    if (client && driveConfig && topics.length > 0) {
      const favFolder = topics.find((t) => t.title.toLowerCase() === "favourite" || t.title.toLowerCase() === "favorite");
      if (favFolder) loadFavourites(client, driveConfig, favFolder.id).catch(() => {});
    }
  }, [client, driveConfig, topics, loadFavourites]);

  const favouriteChunks = useMemo(() => new Set(favouriteFiles.map((f) => f.manifest.chunks.join(","))), [favouriteFiles]);

  const handleToggleLike = useCallback(
    async (file: DriveFile) => {
      if (!client || !driveConfig) return;
      const favFolder = topics.find((t) => t.title.toLowerCase() === "favourite" || t.title.toLowerCase() === "favorite");
      if (!favFolder) {
        triggerToast("Favourite folder not initialized. Please wait or refresh.", "error");
        return;
      }
      try {
        await toggleFavourite(client, driveConfig, file, favFolder.id);
      } catch {
        triggerToast("Failed to update Favourite status.", "error");
      }
    },
    [client, driveConfig, topics, toggleFavourite, triggerToast]
  );

  useEffect(() => {
    if (!client || !driveConfig) return;
    const handler = (event: MessageEvent) => {
      const currentPreviewFile = previewFileRef.current;
      const streamFiles = [...(currentPreviewFile ? [currentPreviewFile] : []), ...files, ...getAllFiles()];
      handleStreamRequest(client, driveConfig, event, streamFiles);
    };
    navigator.serviceWorker?.addEventListener("message", handler);
    return () => navigator.serviceWorker?.removeEventListener("message", handler);
  }, [client, driveConfig, files, getAllFiles]);

  useDriveBootVerify({
    connected, client, driveConfig, syncing, initDrive, verifyOrRecoverDrive,
    onGroupRecovered: () => {
      setActiveFolderId(null);
      resetFiles();
      triggerToast("Previous Drive group was unavailable on Telegram. Created a new Drive group automatically.", "info");
    },
  });

  useEffect(() => {
    if (!client || !driveConfig || topics.length === 0 || indexing) return;
    const timer = window.setTimeout(() => void indexAllFolders(client, driveConfig, topics), 1500);
    return () => window.clearTimeout(timer);
  }, [client, driveConfig, topics, indexing, indexAllFolders]);

  const botCheckedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!client || !driveConfig?.chatId || !fileSharingEnabled) return;
    const key = `${driveConfig.chatId}`;
    if (botCheckedRef.current === key) return;
    const timer = window.setTimeout(() => {
      botCheckedRef.current = key;
      ensureBotIsAdmin(client, driveConfig).catch(() => {});
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [client, driveConfig, fileSharingEnabled]);

  useEffect(() => {
    if (client && driveConfig && activeFolderId !== null) void loadFiles(client, driveConfig, activeFolderId);
  }, [client, driveConfig, activeFolderId, loadFiles]);

  const closePreviewState = useCallback(() => {
    previewAbortControllerRef.current?.abort();
    previewAbortControllerRef.current = null;
    previewRequestId.current += 1;
    previewFileRef.current = null;
    revokePreviewBlobUrl();
    setPreviewFile(null); setPreviewUrl(null); setPreviewProgress(null); setPreviewError(null);
  }, [revokePreviewBlobUrl]);

  const resetLocalWorkspace = useCallback(() => {
    setActiveFolderId(null);
    closePreviewState();
    resetDrive();
    resetFiles();
  }, [closePreviewState, resetDrive, resetFiles]);

  const handlePreview = useCallback(
    async (file: DriveFile) => {
      if (!client || !driveConfig) return;
      previewAbortControllerRef.current?.abort();
      const controller = new AbortController();
      previewAbortControllerRef.current = controller;
      const requestId = ++previewRequestId.current;
      previewFileRef.current = file;
      revokePreviewBlobUrl();
      setPreviewFile(file);
      setPreviewUrl(null);
      setPreviewError(null);

      await loadFilePreviewUrl(client, driveConfig, file, controller.signal, {
        isCurrentPreview: () => previewRequestId.current === requestId && previewFileRef.current?.id === file.id,
        setPreviewProgress, setPreviewError, setPreviewUrl,
        onBlobUrlCreated: (url) => { previewUrlRef.current = url; },
      });
    },
    [client, driveConfig, revokePreviewBlobUrl]
  );

  const handleConfirmRename = useCallback(
    async (newName: string) => {
      if (!renameTarget || !client) return;
      if (renameTarget.type === "folder" && renameTarget.folder) {
        await renameFolder(client, renameTarget.folder.id, newName);
      } else if (renameTarget.type === "file" && renameTarget.file && driveConfig) {
        const file = renameTarget.file;
        const nextName = normalizeRenamedFileName(file, newName);
        if (!nextName || nextName === file.name) return;
        await renameFile(client, driveConfig, file, nextName);
        if (previewFile?.id === file.id) {
          setPreviewFile({ ...file, name: nextName, manifest: { ...file.manifest, fileName: nextName } });
        }
      }
    },
    [client, driveConfig, renameFolder, renameFile, renameTarget, previewFile]
  );

  const handleLogout = useCallback(async () => {
    await logout();
    resetLocalWorkspace();
  }, [logout, resetLocalWorkspace]);

  const handleUnlinkVault = useCallback(() => {
    triggerConfirm(
      "Unlink Encrypted Cloud Vault",
      `This will permanently unlink the encrypted Telegram session stored in Cloudflare D1 for ${ssoUser?.email || "your account"}. Your files inside Telegram remain intact. Proceed?`,
      async () => {
        const unlinked = await unlinkDriveVault(authuser, { expectedUserId: ssoUser?.id });
        if (!unlinked) {
          triggerToast("Failed to unlink cloud vault.", "error");
          return;
        }
        await logout();
        resetLocalWorkspace();
        retryStartup();
        triggerToast("Encrypted cloud vault unlinked.", "success");
      }
    );
  }, [authuser, ssoUser, logout, resetLocalWorkspace, retryStartup, triggerConfirm, triggerToast]);

  const handleClearCache = useCallback(() => {
    triggerConfirm(
      "Clear Local Browser Cache",
      "This will clear local browser cache and disconnect local sessions on this device. Your encrypted cloud vault in D1 is preserved unless you explicitly unlink it.",
      async () => {
        await clearCache();
        resetLocalWorkspace();
        triggerToast("Local browser cache cleared.", "success");
      }
    );
  }, [clearCache, resetLocalWorkspace, triggerConfirm, triggerToast]);

  const {
    redirectingToSso,
    authReturnError,
    handleRetrySsoBoot,
    handleSwitchSsoAccount,
    handleSignOutSsoSlot: signOutSsoSlotAction,
    handleSignOutAllSso,
  } = useSsoSessionActions({
    startupState,
    ssoUser,
    authuser,
    hasShareLink: Boolean(getShareIdFromUrl()),
    setAuthuser,
    setSsoUser,
    setSsoAccounts,
    setSsoActiveId,
    disconnectSessionForSwitch,
    resetLocalWorkspace,
    retryStartup,
    triggerToast,
  });

  const handleSignOutSsoSlot = useCallback(
    async (slotId: string) => {
      await signOutSsoSlotAction(slotId);
    }, [signOutSsoSlotAction]);

  if (booting && startupState.phase === "checking_identity") {
    return <LoadingScreen message="Bansify Drive" subtext="Verifying your Bansify identity..." />;
  }

  if (redirectingToSso) {
    return <LoadingScreen message="Bansify Drive" subtext="Redirecting to Bansify Accounts..." />;
  }

  const showStatusInsteadOfWizard =
    !manualRelinkOpen &&
    (startupState.phase === "identity_error" ||
      startupState.phase === "vault_error" ||
      startupState.phase === "telegram_connecting" ||
      startupState.phase === "telegram_error");

  if (!connected) {
    return (
      <PreAuthScreen
        showStatusInsteadOfWizard={showStatusInsteadOfWizard}
        startupState={startupState} ssoUser={ssoUser} ssoAccounts={ssoAccounts} ssoActiveId={ssoActiveId} authuser={authuser}
        userProfile={userProfile} accounts={accounts} activeAccountId={activeAccountId} authState={authState}
        theme={theme} setTheme={setTheme}
        onLogout={handleLogout} onClearCache={handleClearCache}
        switchAccount={switchAccount} removeAccount={removeAccount} beginAddAccount={beginAddAccount}
        retryStartup={handleRetrySsoBoot} importLegacySessionToVault={importLegacySessionToVault}
        exportLegacySessionBackup={exportLegacySessionBackup}
        forceResetCorruptVaultAndRelink={forceResetCorruptVaultAndRelink}
        setManualRelinkOpen={setManualRelinkOpen}
        startAuth={startAuth} submitOtp={submitOtp} submitPassword={submitPassword}
        onSwitchSsoAccount={handleSwitchSsoAccount} onSignOutSsoSlot={handleSignOutSsoSlot}
        onSignOutAllSso={handleSignOutAllSso} onUnlinkVault={handleUnlinkVault}
        authReturnError={authReturnError}
        receiveShareOpen={receiveShareOpen}
        receiveShareHash={receiveShareHash}
        workerUrl={workerUrl}
        onCloseReceiveShare={() => { setReceiveShareOpen(false); setReceiveShareHash(""); }}
      />
    );
  }

  if (syncing || !driveConfig) {
    return <LoadingScreen message="Setting up your drive" subtext={syncStatus || "Connecting to Telegram network..."} />;
  }

  return (
    <>
      <VaultSyncBanner vaultSyncState={vaultSyncState} onRetrySave={retryVaultSave} onExportLegacySession={exportLegacySessionBackup} />
      <Suspense fallback={<LoadingScreen message="Loading Drive Workspace" subtext="Preparing your folders and files..." />}>
        <DriveShell
          activeNav={shellSection}
          onNavSelect={handleNavSelect}
          onUpload={triggerUpload}
          onCreateFolder={() => setCreateFolderSignal((n) => n + 1)}
          onOpenReceiveShare={() => { setReceiveShareHash(""); setReceiveShareOpen(true); }}
          onOpenSettings={() => setSettingsSignal((n) => n + 1)}
          open={navOpen}
          onClose={() => setNavOpen(false)}
          userName={ssoUser?.name || userProfile?.firstName || userProfile?.username || "You"}
          userEmail={ssoUser?.email}
          userAvatarUrl={ssoUser?.avatarUrl || userProfile?.avatarUrl}
          userInitial={(ssoUser?.name || userProfile?.firstName || userProfile?.username || "U").charAt(0).toUpperCase()}
          usedBytes={totalBytesUsed}
          limitBytes={storageLimitBytes}
        >
        <Dashboard
          embedded
          settingsSignal={settingsSignal}
          createFolderSignal={createFolderSignal}
          onOpenNav={() => setNavOpen(true)}
          shellSection={shellSection}
          storageUsedBytes={totalBytesUsed}
          storageLimitBytes={storageLimitBytes}
          favouriteFiles={favouriteFiles}
          client={client} driveConfig={driveConfig} topics={topics} files={files}
          loadingFiles={loadingFiles} uploads={uploads} downloadProgress={downloadProgress}
          onFolderClick={setActiveFolderId} onBackToRoot={() => setActiveFolderId(null)}
          onCreateFolder={async (name) => { if (client) await addFolder(client, name); }}
          onRenameFolder={(folder) => setRenameTarget({ type: "folder", folder })}
          onDeleteFolder={(id) => {
            if (!client) return;
            triggerConfirm("Delete Folder", "Are you sure you want to delete this folder and all its contents?", async () => {
              await removeFolder(client, id);
              if (activeFolderId === id) setActiveFolderId(null);
              triggerToast("Folder deleted successfully.", "success");
            });
          }}
          onFileDrop={async (dropped) => {
            if (!client || !driveConfig || dropped.length === 0) return;
            const target = resolveUploadTargetFolder(activeFolderId, topics);
            const results = await Promise.allSettled(dropped.map((f) => uploadFile(client, driveConfig, target.id, f)));
            const failed = results.filter((r) => r.status === "rejected").length;
            if (failed > 0) triggerToast(`${failed} of ${dropped.length} upload(s) failed.`, "error");
            else triggerToast(`Uploaded ${dropped.length} file${dropped.length === 1 ? "" : "s"} to ${target.title}.`, "success");
          }}
          onDownload={async (file) => { if (client && driveConfig) await downloadFile(client, driveConfig, file); }}
          onDownloadFilesBatch={(batch) => downloadFilesBatch(client!, driveConfig!, batch)}
          onCancelUpload={cancelUpload} onCancelDownload={cancelDownload}
          onRenameFile={(file) => setRenameTarget({ type: "file", file })}
          onDeleteFile={(file) => {
            if (!client || !driveConfig) return;
            triggerConfirm("Delete File", `Are you sure you want to delete "${file.name}"?`, async () => {
              await deleteFile(client, driveConfig, file);
              triggerToast("File deleted successfully.", "success");
            });
          }}
          onMoveFile={async (filesToMove, targetFolderId) => (client && driveConfig ? moveFilesBatch(client, driveConfig, filesToMove, targetFolderId) : false)}
          onCopyFile={async (filesToCopy, targetFolderId) => (client && driveConfig ? copyFilesBatch(client, driveConfig, filesToCopy, targetFolderId) : false)}
          onLogout={handleLogout} userProfile={userProfile} accounts={accounts} activeAccountId={activeAccountId}
          onAddAccount={async () => { await beginAddAccount(); setActiveFolderId(null); closePreviewState(); resetDrive(); resetFiles(); }}
          onSwitchAccount={async (uid) => { await switchAccount(uid); setActiveFolderId(null); closePreviewState(); resetDrive(); resetFiles(); }}
          onRemoveAccount={removeAccount} activeFolderId={activeFolderId}
          filterTopics={filterTopics} filterFiles={filterFiles} onPreview={handlePreview}
          allFiles={allFilesList} recentFiles={getRecentFiles(12)}
          onDeleteFilesBatch={(filesToDel) => deleteFilesBatch(client!, driveConfig!, filesToDel)}
          theme={theme} setTheme={setTheme}
          onJoinUpdateChannel={handleJoinUpdateChannel} joiningChannel={joiningChannel}
          onClearCache={handleClearCache} triggerConfirm={triggerConfirm} triggerToast={triggerToast}
          favouriteChunks={favouriteChunks} onToggleLike={handleToggleLike}
          onShare={(file) => setSharingFile(file)}
          fileSharingEnabled={fileSharingEnabled} onToggleFileSharing={handleToggleFileSharing}
          onOpenReceiveShare={(hash?: string) => { setReceiveShareHash(hash || ""); setReceiveShareOpen(true); }}
          ssoUser={ssoUser}
          ssoAccounts={ssoAccounts} ssoActiveId={ssoActiveId} authuser={authuser}
          onSwitchSsoAccount={handleSwitchSsoAccount} onSignOutSsoSlot={handleSignOutSsoSlot}
          onSignOutAllSso={handleSignOutAllSso} onUnlinkVault={handleUnlinkVault}
        />
        </DriveShell>
        <AppModals
          client={client} driveConfig={driveConfig} topics={topics}
          activeFolderId={activeFolderId} authuser={authuser}
          previewFile={previewFile} previewUrl={previewUrl}
          previewProgress={previewProgress} previewError={previewError}
          favouriteChunks={favouriteChunks} onToggleLike={handleToggleLike}
          onDownload={async (f) => { if (client && driveConfig) await downloadFile(client, driveConfig, f); }}
          onClosePreview={closePreviewState}
          previewMoveCopyFile={previewMoveCopyFile} setPreviewMoveCopyFile={setPreviewMoveCopyFile}
          onMoveFile={async (fList, targetId) => (client && driveConfig ? moveFilesBatch(client, driveConfig, fList, targetId) : false)}
          onCopyFile={async (fList, targetId) => (client && driveConfig ? copyFilesBatch(client, driveConfig, fList, targetId) : false)}
          sharingFile={sharingFile} setSharingFile={setSharingFile}
          receiveShareOpen={receiveShareOpen} receiveShareHash={receiveShareHash} workerUrl={workerUrl}
          onCloseReceiveShare={() => { setReceiveShareOpen(false); setReceiveShareHash(""); }}
          onReceiveShareSuccess={(targetTopicId) => {
            if (client && driveConfig) {
              const topicToLoad = targetTopicId ?? activeFolderId ?? (topics.length > 0 ? topics[0].id : 0);
              void loadFiles(client, driveConfig, topicToLoad, true);
            }
          }}
          renameTarget={renameTarget} setRenameTarget={setRenameTarget}
          onConfirmRename={handleConfirmRename}
          showJoinPrompt={showJoinPrompt} joiningChannel={joiningChannel}
          onSkipJoinChannel={handleSkipJoinChannel} onJoinUpdateChannel={handleJoinUpdateChannel}
          toast={toast} confirmState={confirmState}
          onCloseConfirm={() => setConfirmState((prev) => ({ ...prev, show: false }))}
        />
        <UploadFab onUpload={triggerUpload} />
        <input ref={uploadInputRef} type="file" multiple className="hidden" onChange={(e) => { void handleUploadInput(e); }} />
      </Suspense>
    </>
  );
}
