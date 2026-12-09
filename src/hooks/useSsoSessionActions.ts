import { useCallback, useEffect, useRef, useState } from "react";
import { ACCOUNTS_WEB_ORIGIN, buildSignInUrl } from "../config/brand";
import { buildDriveSigninUrl, clearAuthReturnMarker, isAuthReturnUrl } from "../lib/authRedirect";
import { preloadAccountMenuWidget } from "../lib/accountMenuWidget";
import { signOutAllSso, signOutSsoSlot, slotUrl, switchSsoAccount } from "../lib/bansifySso";
import type { GothwadAccountItem, GothwadSsoUser, StartupState } from "../types";

interface UseSsoSessionActionsParams {
  startupState: StartupState;
  ssoUser: GothwadSsoUser | null;
  authuser: number;
  hasShareLink: boolean;
  setAuthuser: (slot: number) => void;
  setSsoUser: (user: GothwadSsoUser | null) => void;
  setSsoAccounts: (accounts: GothwadAccountItem[]) => void;
  setSsoActiveId: (id: string | null) => void;
  disconnectSessionForSwitch: (nextOwnerUserId?: string | null) => Promise<void>;
  resetLocalWorkspace: () => void;
  retryStartup: () => void;
  triggerToast: (message: string, type?: "success" | "error" | "info") => void;
}

export function useSsoSessionActions(params: UseSsoSessionActionsParams) {
  const {
    startupState,
    ssoUser,
    authuser,
    hasShareLink,
    setAuthuser,
    setSsoUser,
    setSsoAccounts,
    setSsoActiveId,
    disconnectSessionForSwitch,
    resetLocalWorkspace,
    retryStartup,
    triggerToast,
  } = params;

  const [authReturnFailed, setAuthReturnFailed] = useState(
    () => typeof window !== "undefined" && isAuthReturnUrl(window.location.href)
  );
  const redirectedRef = useRef(false);

  const isConfirmedAnon = startupState.phase === "confirmed_anonymous" && !ssoUser && !hasShareLink;
  const authReturnError = isConfirmedAnon && authReturnFailed;
  const redirectingToSso = isConfirmedAnon && !authReturnFailed;

  useEffect(() => {
    if (!ssoUser) return;
    preloadAccountMenuWidget();
    if (typeof window !== "undefined") {
      const clean = clearAuthReturnMarker(window.location.href);
      if (clean !== window.location.href) {
        window.history.replaceState(window.history.state, "", clean);
      }
    }
  }, [ssoUser]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!isConfirmedAnon) return;
    if (authReturnFailed) {
      const clean = clearAuthReturnMarker(window.location.href);
      if (clean !== window.location.href) {
        window.history.replaceState(window.history.state, "", clean);
      }
      return;
    }
    if (redirectedRef.current) return;
    redirectedRef.current = true;
    window.location.replace(buildDriveSigninUrl(`${ACCOUNTS_WEB_ORIGIN}/signin`, window.location.href));
  }, [isConfirmedAnon, authReturnFailed]);

  const handleRetrySsoBoot = useCallback(() => {
    redirectedRef.current = false;
    setAuthReturnFailed(false);
    retryStartup();
  }, [retryStartup]);

  const handleSwitchSsoAccount = useCallback(
    async (target: GothwadAccountItem) => {
      const res = await switchSsoAccount({ id: target.id, authuser: target.authuser ?? authuser });
      if (!res.ok) {
        if (res.conflict) {
          const fallback = buildSignInUrl(window.location.href, { choose: true });
          window.location.assign(res.reauthUrl || fallback);
          return;
        }
        triggerToast(res.error || "Could not switch Bansify account.", "error");
        return;
      }
      const nextSlot = target.authuser ?? 0;
      await disconnectSessionForSwitch(target.id);
      resetLocalWorkspace();
      setAuthuser(nextSlot);
      window.history.replaceState(null, "", slotUrl(nextSlot));
      retryStartup();
    },
    [authuser, disconnectSessionForSwitch, resetLocalWorkspace, retryStartup, setAuthuser, triggerToast]
  );

  const handleSignOutSsoSlot = useCallback(
    async (slotId: string) => {
      const res = await signOutSsoSlot(slotId, authuser);
      if (!res.ok) {
        triggerToast(res.error || "Could not sign out account.", "error");
        return;
      }
      if (!res.signedOutAll && Array.isArray(res.accounts) && res.accounts.length > 0) {
        const next = res.accounts.find((a) => a.id === res.activeId) ?? res.accounts[0];
        const nextSlot = Number.isInteger(next.authuser) ? next.authuser : 0;
        await disconnectSessionForSwitch(next.id);
        resetLocalWorkspace();
        setAuthuser(nextSlot);
        window.history.replaceState(null, "", slotUrl(nextSlot));
        retryStartup();
        return;
      }
      await disconnectSessionForSwitch(null);
      resetLocalWorkspace();
      setSsoUser(null);
      setSsoAccounts([]);
      setSsoActiveId(null);
      redirectedRef.current = false;
      setAuthReturnFailed(false);
      retryStartup();
    },
    [
      authuser,
      disconnectSessionForSwitch,
      resetLocalWorkspace,
      retryStartup,
      setAuthuser,
      setSsoAccounts,
      setSsoActiveId,
      setSsoUser,
      triggerToast,
    ]
  );

  const handleSignOutAllSso = useCallback(async () => {
    const res = await signOutAllSso(authuser);
    if (!res.ok) {
      triggerToast(res.error || "Could not sign out of all accounts.", "error");
      return;
    }
    await disconnectSessionForSwitch(null);
    resetLocalWorkspace();
    setSsoUser(null);
    setSsoAccounts([]);
    setSsoActiveId(null);
    redirectedRef.current = false;
    setAuthReturnFailed(false);
    retryStartup();
  }, [
    authuser,
    disconnectSessionForSwitch,
    resetLocalWorkspace,
    retryStartup,
    setSsoAccounts,
    setSsoActiveId,
    setSsoUser,
    triggerToast,
  ]);

  return {
    redirectingToSso,
    authReturnError,
    handleRetrySsoBoot,
    handleSwitchSsoAccount,
    handleSignOutSsoSlot,
    handleSignOutAllSso,
  };
}
