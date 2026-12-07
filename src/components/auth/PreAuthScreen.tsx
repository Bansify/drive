import { Header } from "../layout/Header";
import { StartupStatusView } from "./StartupStatusView";
import { AuthWizard } from "./AuthWizard";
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
  submitOtp: (code: string) => void | Promise<void>;
  submitPassword: (password: string) => void | Promise<void>;
  onSwitchSsoAccount: (acct: GothwadAccountItem) => void | Promise<void>;
  onSignOutSsoSlot: (slotId: string) => void | Promise<void>;
  onSignOutAllSso: () => void | Promise<void>;
  onUnlinkVault: () => void;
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
    startAuth, submitOtp, submitPassword,
    onSwitchSsoAccount, onSignOutSsoSlot, onSignOutAllSso, onUnlinkVault,
  } = props;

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
      {showStatusInsteadOfWizard ? (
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
            onOtpSubmit={submitOtp} onPasswordSubmit={submitPassword}
            ssoUser={ssoUser} onSignOutSso={onSignOutAllSso}
          />
        </>
      )}
    </div>
  );
}
