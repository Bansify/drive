import type { TelegramClient } from "@mtcute/web";
import type { DriveConfig, DriveFile, SavedAccount, TopicFolder, UserProfile } from "../../types";
import type { Theme } from "../../hooks/useTheme";
import { CreateFolderModal } from "./CreateFolderModal";
import { MoveCopyModal } from "./MoveCopyModal";
import { FileInfoModal } from "./FileInfoModal";
import { SettingsModal } from "./SettingsModal";
import { CommandPalette } from "./CommandPalette";
import { FolderCustomizeModal } from "./FolderCustomizeModal";
import { RecentUploadContextMenu } from "./DashboardOverlays";

interface DashboardModalsProps {
  client?: TelegramClient | null;
  driveConfig?: DriveConfig | null;
  topics: TopicFolder[];
  allFiles: DriveFile[];
  activeFolderId: number | null;
  userProfile: UserProfile | null;
  hasPlus?: boolean;
  hasVerifiedBadge?: boolean;
  accounts: SavedAccount[];
  activeAccountId: string | null;
  theme: Theme;
  setTheme: (t: Theme) => void;
  fileSharingEnabled?: boolean;
  joiningChannel: boolean;
  showCreateFolder: boolean;
  showSettingsModal: boolean;
  showCommandPalette: boolean;
  customizingFolder: TopicFolder | null;
  moveCopyTarget: { open: boolean; files: DriveFile[] } | null;
  infoModalFile: DriveFile | null;
  recentContextMenu: { visible: boolean; x: number; y: number; file: DriveFile | null };
  onCloseCreateFolder: () => void;
  onCreateFolder: (title: string) => void | Promise<unknown>;
  onCloseSettings: () => void;
  onCloseCommandPalette: () => void;
  onCloseCustomizeFolder: () => void;
  onCustomizeFolder?: (topicId: number, colorTag?: string, iconName?: string) => void;
  onCloseMoveCopy: () => void;
  onMoveFile?: (files: DriveFile[], targetTopicId: number) => Promise<boolean>;
  onCopyFile?: (files: DriveFile[], targetTopicId: number) => Promise<boolean>;
  onClearSelection: () => void;
  onCloseInfoModal: () => void;
  onCloseRecentMenu: () => void;
  onOpenMoveCopy: (files: DriveFile[]) => void;
  onOpenDetails: (file: DriveFile) => void;
  onOpenSettings: () => void;
  onOpenCreateFolder: () => void;
  onFolderClick: (id: number) => void;
  onBackToRoot: () => void;
  onPreview: (file: DriveFile) => void;
  onDownload: (file: DriveFile) => void | Promise<void>;
  onShare?: (file: DriveFile) => void;
  onRenameFile: (file: DriveFile) => void;
  onDeleteFile: (file: DriveFile) => void;
  onDeleteFilesBatch: (files: DriveFile[]) => Promise<boolean>;
  onUploadClick?: () => void;
  onOpenReceiveShare?: (initialHash?: string) => void;
  onAddAccount: () => void;
  onSwitchAccount: (userId: string) => void;
  onRemoveAccount: (userId: string) => void;
  onLogout: () => void;
  onClearCache?: () => void | Promise<void>;
  onToggleFileSharing?: () => void;
  onJoinUpdateChannel?: () => void | Promise<void>;
  triggerToast?: (msg: string, type?: "success" | "error" | "info") => void;
}

export function DashboardModals(p: DashboardModalsProps) {
  return (
    <>
      <MoveCopyModal
        open={Boolean(p.moveCopyTarget?.open)}
        onClose={p.onCloseMoveCopy}
        files={p.moveCopyTarget?.files || []}
        folders={p.topics}
        onMove={async (targetFolderId) => {
          if (p.moveCopyTarget?.files && p.onMoveFile) {
            const ok = await p.onMoveFile(p.moveCopyTarget.files, targetFolderId);
            if (ok) p.onClearSelection();
          }
        }}
        onCopy={async (targetFolderId) => {
          if (p.moveCopyTarget?.files && p.onCopyFile) {
            const ok = await p.onCopyFile(p.moveCopyTarget.files, targetFolderId);
            if (ok) p.onClearSelection();
          }
        }}
      />

      <FileInfoModal
        open={Boolean(p.infoModalFile)}
        onClose={p.onCloseInfoModal}
        file={p.infoModalFile}
        onDownload={(f) => void p.onDownload(f)}
        onRename={p.onRenameFile}
      />

      {p.recentContextMenu.visible && p.recentContextMenu.file && (
        <RecentUploadContextMenu
          file={p.recentContextMenu.file}
          x={p.recentContextMenu.x}
          y={p.recentContextMenu.y}
          onClose={p.onCloseRecentMenu}
          onPreview={p.onPreview}
          onOpenDetails={p.onOpenDetails}
          onDownload={p.onDownload}
          onOpenMoveCopy={p.onOpenMoveCopy}
          onShare={p.onShare}
          onRenameFile={p.onRenameFile}
          onDeleteFile={p.onDeleteFile}
        />
      )}

      <SettingsModal
        open={p.showSettingsModal}
        onClose={p.onCloseSettings}
        userProfile={p.userProfile}
        hasPlus={p.hasPlus}
        hasVerifiedBadge={p.hasVerifiedBadge}
        accounts={p.accounts}
        activeAccountId={p.activeAccountId}
        allFiles={p.allFiles}
        client={p.client}
        driveConfig={p.driveConfig}
        topics={p.topics}
        onDeleteFilesBatch={p.onDeleteFilesBatch}
        triggerToast={p.triggerToast}
        onAddAccount={p.onAddAccount}
        onSwitchAccount={p.onSwitchAccount}
        onRemoveAccount={p.onRemoveAccount}
        onLogout={p.onLogout}
        onClearCache={p.onClearCache}
        theme={p.theme}
        setTheme={p.setTheme}
        fileSharingEnabled={p.fileSharingEnabled}
        onToggleFileSharing={p.onToggleFileSharing}
        onJoinUpdateChannel={p.onJoinUpdateChannel}
        joiningChannel={p.joiningChannel}
      />

      <CreateFolderModal
        open={p.showCreateFolder}
        onClose={p.onCloseCreateFolder}
        onSubmit={p.onCreateFolder}
      />

      <CommandPalette
        open={p.showCommandPalette}
        onClose={p.onCloseCommandPalette}
        topics={p.topics}
        allFiles={p.allFiles}
        onSelectFolder={(folderId) => (folderId === null ? p.onBackToRoot() : p.onFolderClick(folderId))}
        onPreviewFile={p.onPreview}
        onUpload={() => p.onUploadClick?.()}
        onCreateFolder={p.onOpenCreateFolder}
        onOpenSettings={p.onOpenSettings}
        onOpenReceiveShare={() => p.onOpenReceiveShare?.()}
      />

      <FolderCustomizeModal
        folder={p.customizingFolder}
        onClose={p.onCloseCustomizeFolder}
        onSave={(topicId, colorTag, iconName) => p.onCustomizeFolder?.(topicId, colorTag, iconName)}
      />
    </>
  );
}
