/**
 * =============================================================================
 * AUTHENTICATED-SHELL ACCOUNT MENU CONTROLLER
 * Opens the shared Bansify account sheet (switch / sign out / manage account)
 * from the authenticated Drive shell. The pre-auth surfaces already expose the
 * sheet through the legacy header; this helper gives the post-auth design
 * system the same one menu instead of a dead settings-only avatar.
 *
 * Returns `false` when there is no verified Bansify identity to render, so
 * callers can fall back to the settings surface instead of opening a sheet
 * with nothing in it.
 * =============================================================================
 */

import { ACCOUNTS_WEB_ORIGIN } from "../config/brand";
import { slotUrl } from "./bansifySso";
import { openAccountMenu } from "./accountMenuWidget";
import type { Theme } from "../hooks/useTheme";
import type { GothwadAccountItem, GothwadSsoUser } from "../types";

export interface DriveAccountMenuArgs {
  ssoUser: GothwadSsoUser | null;
  ssoAccounts: GothwadAccountItem[];
  ssoActiveId?: string | null;
  authuser: number;
  hasPlus?: boolean;
  hasVerifiedBadge?: boolean;
  theme: Theme;
  onSwitchSsoAccount?: (acct: GothwadAccountItem) => void | Promise<void>;
  onSignOutSsoSlot?: (slotId: string) => void | Promise<void>;
  onSignOutAllSso?: () => void | Promise<void>;
  onUnlinkVault?: () => void | Promise<void>;
  onOpenSettings: () => void;
  onOpenReceiveShare?: (hash?: string) => void;
}

/**
 * Opens the shared account sheet anchored to the top-right chrome (the design
 * system avatar sits there). `anchorEl` is intentionally omitted: the sheet's
 * default position already matches the avatar, and a stale element reference
 * after a re-render would misplace it.
 */
export function openDriveAccountMenu(args: DriveAccountMenuArgs): boolean {
  const { ssoUser, ssoAccounts, ssoActiveId, authuser, hasPlus, hasVerifiedBadge, theme } = args;
  if (!ssoUser && ssoAccounts.length === 0) return false;

  const activeId = ssoActiveId || ssoUser?.id || ssoAccounts[0]?.id || null;
  const effectiveUser: GothwadSsoUser | null = ssoUser ?? (ssoAccounts[0] ? {
    id: ssoAccounts[0].id,
    username: ssoAccounts[0].username || ssoAccounts[0].email.split("@")[0],
    email: ssoAccounts[0].email,
    name: ssoAccounts[0].name,
    firstName: ssoAccounts[0].firstName,
    lastName: ssoAccounts[0].lastName,
    avatar_url: ssoAccounts[0].avatarUrl ?? ssoAccounts[0].avatar_url ?? null,
  } : null);

  openAccountMenu(
    {
      user: effectiveUser,
      accounts: ssoAccounts,
      activeId,
      authuser,
      ...(typeof hasPlus === "boolean" ? { hasPlus } : {}),
      ...(typeof hasVerifiedBadge === "boolean" ? { hasVerifiedBadge } : {}),
    },
    {
      theme,
      nextUrl: window.location.href,
      manageAccountHref: `${ACCOUNTS_WEB_ORIGIN}/u/${authuser}/me`,
      accountHref: (acct) => slotUrl(acct.authuser ?? 0),
      onSwitchAccount: async (target) => {
        await args.onSwitchSsoAccount?.(target);
      },
      onSignOutAccount: async (slotId) => {
        await args.onSignOutSsoSlot?.(slotId);
      },
      onSignOutAll: async () => {
        await args.onSignOutAllSso?.();
      },
      extraActions: [
        { label: "Drive Vault & Storage Settings", onClick: () => args.onOpenSettings() },
        ...(args.onOpenReceiveShare
          ? [{ label: "Redeem Shared Link or Hash", onClick: () => args.onOpenReceiveShare?.() }]
          : []),
        ...(args.onUnlinkVault
          ? [{ label: "Unlink Telegram Cloud Vault...", onClick: () => void args.onUnlinkVault?.() }]
          : []),
      ],
    }
  );
  return true;
}
