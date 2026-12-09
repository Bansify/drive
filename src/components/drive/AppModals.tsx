import React, { Suspense, lazy } from "react";
import type { TelegramClient } from "@mtcute/web";
import type { DriveConfig, DriveFile, TopicFolder } from "../../types";
import { MoveCopyModal } from "./MoveCopyModal";
import { ShareModal } from "./ShareModal";
import { ReceiveShareModal } from "./ReceiveShareModal";
import { RenameModal } from "./RenameModal";
import { Modal } from "../ui/Modal";
import { DuplicateConflictModal, type ConflictResolution } from "./DuplicateConflictModal";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { ToastStack, type ToastItem } from "../ui/ToastStack";

const PreviewModal = lazy(() =>
  import("./PreviewModal").then((m) => ({ default: m.PreviewModal }))
);

interface AppModalsProps {
  client: TelegramClient | null;
  driveConfig: DriveConfig | null;
  topics: TopicFolder[];
  activeFolderId: number | null;
  authuser: number;
  previewFile: DriveFile | null;
  previewUrl: string | null;
  previewProgress: number | null;
  previewError: string | null;
  favouriteChunks: Set<string>;
  onToggleLike: (file: DriveFile) => void;
  onDownload: (file: DriveFile) => void | Promise<void>;
  onClosePreview: () => void;
  hasPrev?: boolean;
  hasNext?: boolean;
  onPrevFile?: () => void;
  onNextFile?: () => void;
  previewMoveCopyFile: DriveFile | null;
  setPreviewMoveCopyFile: (file: DriveFile | null) => void;
  onMoveFile: (files: DriveFile[], targetFolderId: number) => Promise<boolean>;
  onCopyFile: (files: DriveFile[], targetFolderId: number) => Promise<boolean>;
  sharingFile: DriveFile | null;
  sharingBundleFiles?: DriveFile[];
  setSharingFile: (file: DriveFile | null) => void;
  onCloseShare?: () => void;
  receiveShareOpen: boolean;
  receiveShareHash: string;
  workerUrl: string;
  onCloseReceiveShare: () => void;
  onReceiveShareSuccess: (targetTopicId?: number | null) => void;
  renameTarget: {
    type: "file" | "folder";
    file?: DriveFile;
    folder?: TopicFolder;
  } | null;
  setRenameTarget: (target: null) => void;
  onConfirmRename: (newName: string) => void | Promise<void>;
  showJoinPrompt: boolean;
  joiningChannel: boolean;
  onSkipJoinChannel: () => void;
  onJoinUpdateChannel: () => void | Promise<void>;
  toasts: ToastItem[];
  onDismissToast: (id: string) => void;
  offline?: boolean;
  swUpdateReady?: boolean;
  onReloadForUpdate?: () => void;
  conflictFile?: File | null;
  conflictExistingFile?: DriveFile | null;
  conflictRemainingCount?: number;
  onResolveConflict?: (action: ConflictResolution, applyToAll: boolean) => void;
  onCloseConflict?: () => void;
  confirmState: {
    show: boolean;
    title: string;
    message: string;
    onConfirm: () => void | Promise<void>;
  };
  onCloseConfirm: () => void;
}

export const AppModals: React.FC<AppModalsProps> = ({
  client,
  driveConfig,
  topics,
  activeFolderId,
  authuser,
  previewFile,
  previewUrl,
  previewProgress,
  previewError,
  favouriteChunks,
  onToggleLike,
  onDownload,
  onClosePreview,
  hasPrev = false,
  hasNext = false,
  onPrevFile,
  onNextFile,
  previewMoveCopyFile,
  setPreviewMoveCopyFile,
  onMoveFile,
  onCopyFile,
  sharingFile,
  sharingBundleFiles,
  setSharingFile,
  onCloseShare,
  receiveShareOpen,
  receiveShareHash,
  workerUrl,
  onCloseReceiveShare,
  onReceiveShareSuccess,
  renameTarget,
  setRenameTarget,
  onConfirmRename,
  showJoinPrompt,
  joiningChannel,
  onSkipJoinChannel,
  onJoinUpdateChannel,
  toasts,
  onDismissToast,
  offline = false,
  swUpdateReady = false,
  onReloadForUpdate,
  conflictFile = null,
  conflictExistingFile = null,
  conflictRemainingCount = 0,
  onResolveConflict,
  onCloseConflict,
  confirmState,
  onCloseConfirm,
}) => (
  <>
    {previewFile && (
      <ErrorBoundary onReset={onClosePreview}>
        <Suspense fallback={null}>
          <PreviewModal
            key={previewFile.id}
            file={previewFile}
            client={client}
            driveConfig={driveConfig}
            url={previewUrl}
            progress={previewProgress}
            error={previewError}
            hasPrev={hasPrev}
            hasNext={hasNext}
            onPrevFile={onPrevFile}
            onNextFile={onNextFile}
            isLiked={favouriteChunks.has(previewFile.manifest.chunks.join(","))}
            onToggleLike={() => onToggleLike(previewFile)}
            onOpenMoveCopy={() => setPreviewMoveCopyFile(previewFile)}
            onDownload={() => onDownload(previewFile)}
            onClose={onClosePreview}
          />
        </Suspense>
      </ErrorBoundary>
    )}

    {previewMoveCopyFile && (
      <MoveCopyModal
        open={Boolean(previewMoveCopyFile)}
        onClose={() => setPreviewMoveCopyFile(null)}
        files={[previewMoveCopyFile]}
        folders={topics}
        onMove={async (targetFolderId) => {
          if (previewMoveCopyFile) await onMoveFile([previewMoveCopyFile], targetFolderId);
        }}
        onCopy={async (targetFolderId) => {
          if (previewMoveCopyFile) await onCopyFile([previewMoveCopyFile], targetFolderId);
        }}
      />
    )}

    {(sharingFile || (sharingBundleFiles && sharingBundleFiles.length > 0)) && (
      <ShareModal
        file={sharingFile || sharingBundleFiles?.[0] || null}
        bundleFiles={sharingBundleFiles}
        driveConfig={driveConfig}
        authuser={authuser}
        onClose={() => {
          setSharingFile(null);
          onCloseShare?.();
        }}
      />
    )}

    {receiveShareOpen && (
      <ErrorBoundary onReset={onCloseReceiveShare}>
        <ReceiveShareModal
          initialHash={receiveShareHash}
          workerUrl={workerUrl}
          driveConfig={driveConfig}
          topics={topics}
          activeFolderId={activeFolderId}
          authuser={authuser}
          onClose={onCloseReceiveShare}
          onSuccess={onReceiveShareSuccess}
        />
      </ErrorBoundary>
    )}

    {renameTarget && (
      <RenameModal
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        initialName={
          renameTarget.type === "folder"
            ? renameTarget.folder?.title || ""
            : renameTarget.file?.name || ""
        }
        itemType={renameTarget.type}
        onSubmit={onConfirmRename}
      />
    )}

    <Modal open={showJoinPrompt} onClose={onSkipJoinChannel} title="Join our Update Channel">
      <div className="space-y-4 text-center sm:text-left select-none">
        <p className="text-sm text-[var(--bansify-on-surface)] dark:text-[var(--bansify-on-surface-variant)] leading-relaxed font-semibold">
          Stay informed with the latest features, releases, and service announcements for Bansify Drive.
        </p>
        <div className="flex items-center justify-center sm:justify-start gap-2 bg-[var(--bansify-primary-container)]/10 text-[var(--bansify-primary)] dark:text-[var(--bansify-inverse-primary)] px-3.5 py-2.5 rounded-2xl border border-[var(--bansify-primary-container)]/15 font-bold text-xs">
          <span>Official Channel:</span>
          <span className="font-mono">@bansifytech</span>
        </div>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
          <button
            onClick={onSkipJoinChannel}
            disabled={joiningChannel}
            className="px-4.5 py-2.5 rounded-2xl bg-[var(--bansify-surface-container-low)] dark:bg-[var(--bansify-outline-variant)]/20 text-[var(--bansify-on-surface-variant)] dark:text-[var(--bansify-on-surface)] text-xs font-bold active:scale-95 transition-all hover:bg-[var(--bansify-outline-variant)]/50 cursor-pointer"
          >
            No thanks
          </button>
          <button
            onClick={() => void onJoinUpdateChannel()}
            disabled={joiningChannel}
            className="px-5 py-2.5 rounded-2xl bg-[var(--bansify-primary-container)] hover:bg-[var(--bansify-primary-container)] text-white text-xs font-bold shadow-md shadow-[var(--bansify-primary-container)]/10 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2"
          >
            {joiningChannel ? "Joining..." : "Join"}
          </button>
        </div>
      </div>
    </Modal>

    <ToastStack
      toasts={toasts}
      onDismiss={onDismissToast}
      offline={offline}
      swUpdateReady={swUpdateReady}
      onReloadForUpdate={onReloadForUpdate}
    />

    {onResolveConflict && onCloseConflict && (
      <DuplicateConflictModal
        file={conflictFile}
        existingFile={conflictExistingFile}
        remainingCount={conflictRemainingCount}
        onResolve={onResolveConflict}
        onClose={onCloseConflict}
      />
    )}

    <Modal open={confirmState.show} onClose={onCloseConfirm} title={confirmState.title}>
      <div className="space-y-4 text-center sm:text-left select-none">
        <p className="text-sm text-[var(--bansify-on-surface)] dark:text-[var(--bansify-on-surface-variant)] leading-relaxed font-semibold">
          {confirmState.message}
        </p>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
          <button
            onClick={onCloseConfirm}
            className="px-4.5 py-2.5 rounded-2xl bg-[var(--bansify-surface-container-low)] dark:bg-[var(--bansify-outline-variant)]/20 text-[var(--bansify-on-surface-variant)] dark:text-[var(--bansify-on-surface)] text-xs font-bold active:scale-95 transition-all hover:bg-[var(--bansify-outline-variant)]/50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={() => void confirmState.onConfirm()}
            className="px-5 py-2.5 rounded-2xl bg-danger hover:bg-danger-600 text-white text-xs font-bold shadow-md shadow-danger/10 active:scale-95 transition-all cursor-pointer"
          >
            Confirm
          </button>
        </div>
      </div>
    </Modal>
  </>
);
