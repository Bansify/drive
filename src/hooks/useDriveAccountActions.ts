import { useState, useCallback, useRef, useEffect } from "react";
import type { TelegramClient } from "@mtcute/web";
import type { DriveConfig, GothwadSsoUser } from "../types";
import { BOT_USERNAME, ensureBotIsAdmin } from "../lib/bot";
import { unlinkDriveVault } from "../lib/bansifySso";

interface UseDriveAccountActionsArgs {
  client: TelegramClient | null;
  driveConfig: DriveConfig | null;
  authuser: number;
  ssoUser: GothwadSsoUser | null;
  logout: () => Promise<void>;
  clearCache: () => Promise<void>;
  resetLocalWorkspace: () => void;
  retryStartup: () => void;
  triggerConfirm: (title: string, message: string, onConfirm: () => void | Promise<void>) => void;
  triggerToast: (message: string, type?: "success" | "error" | "info") => void;
}

export function useDriveAccountActions({
  client,
  driveConfig,
  authuser,
  ssoUser,
  logout,
  clearCache,
  resetLocalWorkspace,
  retryStartup,
  triggerConfirm,
  triggerToast,
}: UseDriveAccountActionsArgs) {
  const [fileSharingEnabled, setFileSharingEnabled] = useState<boolean>(
    () => localStorage.getItem("tg_file_sharing_enabled") === "true"
  );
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

  const handleToggleFileSharing = useCallback(async () => {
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
  }, [fileSharingEnabled, client, driveConfig, triggerToast]);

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

  return {
    fileSharingEnabled,
    botCheckedRef,
    handleToggleFileSharing,
    handleLogout,
    handleUnlinkVault,
    handleClearCache,
  };
}
