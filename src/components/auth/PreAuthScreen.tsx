import { Header } from "../layout/Header";
import { StartupStatusView } from "./StartupStatusView";
import { AuthWizard } from "./AuthWizard";
import { ReceiveShareModal } from "../drive/ReceiveShareModal";
import { ACCOUNTS_WEB_ORIGIN } from "../../config/brand";
import { buildDriveSigninUrl } from "../../lib/authRedirect";
import type { Theme } from "../../hooks/useTheme";
import type {
  AuthState,
  GothwadAccountItem,
  GothwadSsoUser,
  SavedAccount,
  StartupState,
  UserProfile,
} from "../../types";

interface PreAuthScreenProps {
  showStatusInsteadOfWizard: boolean;
  startupState: StartupState;
  ssoUser: GothwadSsoUser | null;
  ssoAccounts: GothwadAccountItem[];
  ssoActiveId?: string | null;
  authuser: number;
  userProfile: UserProfile | null;
  accounts: SavedAccount[];
  activeAccountId: string | null;
  authState: AuthState;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  onLogout: () => void | Promise<void>;
  onClearCache: () => void;
  switchAccount: (userId: string) => void | Promise<void>;
  removeAccount: (userId: string) => void | Promise<void>;
  beginAddAccount: () => void | Promise<void>;
  retryStartup: () => void;
  importLegacySessionToVault: () => Promise<boolean>;
  exportLegacySessionBackup: () => string | null;
  forceResetCorruptVaultAndRelink: () => void;
  setManualRelinkOpen: (open: boolean) => void;
  startAuth: (phone: string, inputApiId?: number, inputApiHash?: string) => void | Promise<void>;
  startQrAuth?: () => void | Promise<void>;
  cancelQrAuth?: () => void;
  submitOtp: (code: string) => void | Promise<void>;
  submitPassword: (password: string) => void | Promise<void>;
  onSwitchSsoAccount: (acct: GothwadAccountItem) => void | Promise<void>;
  onSignOutSsoSlot: (slotId: string) => void | Promise<void>;
  onSignOutAllSso: () => void | Promise<void>;
  onUnlinkVault: () => void;
  authReturnError?: boolean;
  receiveShareOpen?: boolean;
  receiveShareHash?: string;
  workerUrl?: string;
  onCloseReceiveShare?: () => void;
}

/**
 * Pre-auth chrome: the split-view above the sign-in wizard — identity header
 * (when SSO is warm), startup/vault status, or the phone+OTP wizard itself.
 */
export function PreAuthScreen(props: PreAuthScreenProps) {
  const {
    showStatusInsteadOfWizard, startupState, ssoUser, ssoAccounts, ssoActiveId = null, authuser,
    userProfile, accounts, activeAccountId, authState, theme, setTheme,
    onLogout, onClearCache, switchAccount, removeAccount, beginAddAccount,
    retryStartup, importLegacySessionToVault, exportLegacySessionBackup,
    forceResetCorruptVaultAndRelink, setManualRelinkOpen,
    startAuth, startQrAuth, cancelQrAuth, submitOtp, submitPassword,
    onSwitchSsoAccount, onSignOutSsoSlot, onSignOutAllSso, onUnlinkVault,
    authReturnError = false, receiveShareOpen = false, receiveShareHash = "",
    workerUrl = "", onCloseReceiveShare,
  } = props;

  const ssoSignInHref =
    typeof window !== "undefined"
      ? buildDriveSigninUrl(`${ACCOUNTS_WEB_ORIGIN}/signin`, window.location.href)
      : `${ACCOUNTS_WEB_ORIGIN}/signin?choose=1`;

  return (
    <div className="min-h-screen flex flex-col bd-canvas bd-on-variant">
      {ssoUser && (
        <div data-browser-chrome>
          <Header
            driveTitle="Bansify Drive" searchQuery="" onSearchChange={() => {}}
            onLogout={onLogout} userProfile={userProfile} accounts={accounts}
            activeAccountId={activeAccountId} onSwitchAccount={switchAccount}
            onRemoveAccount={removeAccount} onAddAccount={beginAddAccount}
            theme={theme} setTheme={setTheme} onClearCache={onClearCache}
            ssoUser={ssoUser} ssoAccounts={ssoAccounts} ssoActiveId={ssoActiveId} authuser={authuser}
            onSwitchSsoAccount={onSwitchSsoAccount} onSignOutSsoSlot={onSignOutSsoSlot}
            onSignOutAllSso={onSignOutAllSso} onUnlinkVault={onUnlinkVault}
          />
        </div>
      )}
      {authReturnError && !ssoUser ? (
        <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-4 bd-canvas">
          <div className="max-w-md w-full bd-card p-6 border bd-outline shadow-lg space-y-4">
            <h2 className="bd-font-headline text-[18px] font-semibold text-[var(--bansify-on-surface)]">
              Sign in with Bansify Accounts
            </h2>
            <p className="bd-font-body text-[13px] leading-relaxed bd-on-variant">
              Accounts returned to Drive, but your session could not be verified. Check that cookies are enabled for <code className="font-mono">.bansify.com</code> and try signing in again.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a
                href={ssoSignInHref}
                className="flex-1 text-center bd-pill bd-pill-cyan justify-center px-5 py-2.5 text-[13px] font-semibold bd-font-headline"
              >
                Sign in with Bansify Account
              </a>
              <button
                type="button"
                onClick={retryStartup}
                className="bd-pill bd-pill-ghost px-4 py-2.5 text-[13px] font-semibold cursor-pointer"
              >
                Retry
              </button>
            </div>
          </div>
        </div>
      ) : showStatusInsteadOfWizard ? (
        <StartupStatusView
          startupState={startupState} ssoUser={ssoUser} authuser={authuser}
          onRetry={retryStartup} onImportLegacySession={importLegacySessionToVault}
          onExportLegacySession={exportLegacySessionBackup}
          onForceResetCorruptVault={() => { forceResetCorruptVaultAndRelink(); setManualRelinkOpen(true); }}
          onShowManualRelink={() => setManualRelinkOpen(true)}
        />
      ) : (
        <>
          {startupState.legacySessionAvailable && (
            <StartupStatusView
              startupState={startupState} ssoUser={ssoUser} authuser={authuser}
              onRetry={retryStartup} onImportLegacySession={importLegacySessionToVault}
              onExportLegacySession={exportLegacySessionBackup}
              onForceResetCorruptVault={forceResetCorruptVaultAndRelink}
              onShowManualRelink={() => setManualRelinkOpen(true)}
            />
          )}
          <AuthWizard
            state={authState}
            onPhoneSubmit={(phone) => startAuth(phone, authState.apiId, authState.apiHash)}
            onStartQrAuth={startQrAuth}
            onCancelQrAuth={cancelQrAuth}
            onOtpSubmit={submitOtp} onPasswordSubmit={submitPassword}
            ssoUser={ssoUser} onSignOutSso={onSignOutAllSso}
          />
        </>
      )}
      {receiveShareOpen && onCloseReceiveShare && (
        <ReceiveShareModal
          initialHash={receiveShareHash}
          workerUrl={workerUrl}
          authuser={authuser}
          onClose={onCloseReceiveShare}
        />
      )}
    </div>
  );
}
