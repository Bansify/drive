import type { ReactNode } from "react";
import { ScallopBadge, ScallopWatermark } from "./ScallopBadge";
import { PlusAvatarFrame, VerifiedTick } from "../ui/PlusBadge";

export type DriveNavId = "my-drive" | "recent" | "starred";

interface DriveShellProps {
  /** Currently active nav item ("my-drive" | "recent" | "starred"). */
  activeNav: string;
  onNavSelect: (id: DriveNavId) => void;
  /** Opens the file picker / upload flow (wired by the app to the real uploader). */
  onUpload: () => void;
  /** Opens the Create New Folder modal. */
  onCreateFolder?: () => void;
  /** Opens the Redeem Short Share modal. */
  onOpenReceiveShare?: () => void;
  open: boolean;
  onClose: () => void;
  userName: string;
  userEmail?: string | null;
  userAvatarUrl?: string | null;
  userInitial: string;
  hasPlus?: boolean;
  hasVerifiedBadge?: boolean;
  /** Opens the settings surface (wired by the app). */
  onOpenSettings: () => void;
  usedBytes: number;
  limitBytes: number;
  children: ReactNode;
}

function formatBytesShort(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes; let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

const NAV: { id: DriveNavId; label: string; icon: string; iconClass: string }[] = [
  { id: "my-drive", label: "My Drive", icon: "folder", iconClass: "" },
  { id: "recent", label: "Recent", icon: "schedule", iconClass: "text-[var(--bansify-card-purple)]" },
  { id: "starred", label: "Starred", icon: "star_border", iconClass: "text-[var(--bansify-card-peach)]" },
];

export function DriveShell(props: DriveShellProps) {
  const {
    activeNav, onNavSelect, onUpload, onCreateFolder, onOpenReceiveShare,
    open, onClose, userName, userEmail, userAvatarUrl, userInitial, hasPlus = false, hasVerifiedBadge = false, onOpenSettings,
    usedBytes, limitBytes, children,
  } = props;
  const showRing = hasPlus || hasVerifiedBadge;
  const pct = limitBytes > 0 ? Math.min(100, (usedBytes / limitBytes) * 100) : 0;
  const usedLabel = formatBytesShort(usedBytes);
  const limitLabel = formatBytesShort(limitBytes);

  const drawerContent = (
    <>
      <ScallopWatermark />
      <div className="relative z-10 flex flex-col gap-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ScallopBadge pastel="cyan" size={40} icon="cloud" />
            <h1 className="bd-font-headline text-[22px] leading-7 font-medium text-[var(--bansify-on-surface)] truncate">
              Bansify <span className="text-[var(--bansify-card-cyan)]">Drive</span>
            </h1>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-full bd-surface bd-on-variant hover:text-[var(--bansify-on-surface)] transition-colors duration-[120ms]"
          >
            <span className="material-symbols-outlined icon-md">chevron_left</span>
          </button>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onUpload}
            className="bd-pill bd-pill-cyan bd-focus w-full justify-center px-6 py-3 text-[14px] font-semibold bd-font-headline tracking-[0.1px] cursor-pointer"
          >
            <span className="material-symbols-outlined icon-md">upload</span>
            Upload
          </button>
          {onCreateFolder && (
            <button
              type="button"
              onClick={() => { onClose(); onCreateFolder(); }}
              className="bd-pill bd-pill-ghost bd-focus w-full justify-center px-5 py-2.5 text-[13px] font-semibold bd-font-body cursor-pointer"
            >
              <span className="material-symbols-outlined icon-sm">create_new_folder</span>
              New folder
            </button>
          )}
        </div>

        <nav aria-label="Drive sections" className="flex flex-col gap-1">
          {NAV.map((item) => {
            const active = activeNav === item.id;
            const base =
              "w-full flex items-center gap-4 px-4 py-3 rounded-full transition-colors duration-[120ms] ease-out cursor-pointer ";
            const cls = active
              ? base + "bd-chip-active"
              : base + "text-[var(--bansify-on-surface-variant)] hover:bg-[var(--bansify-surface-container)] hover:text-[var(--bansify-on-surface)]";
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => onNavSelect(item.id)}
                className={cls}
              >
                <span className={`material-symbols-outlined icon-md ${active ? "" : item.iconClass}`}>{item.icon}</span>
                <span className={`bd-font-headline text-[14px] font-semibold tracking-[0.1px] ${active ? "" : "bd-font-body font-medium text-[15px]"}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
          {onOpenReceiveShare && (
            <button
              type="button"
              onClick={() => { onClose(); onOpenReceiveShare(); }}
              className="w-full flex items-center gap-4 px-4 py-3 rounded-full transition-colors duration-[120ms] ease-out cursor-pointer text-[var(--bansify-on-surface-variant)] hover:bg-[var(--bansify-surface-container)] hover:text-[var(--bansify-on-surface)]"
            >
              <span className="material-symbols-outlined icon-md text-[var(--bansify-card-blue)]">link</span>
              <span className="bd-font-body font-medium text-[15px]">Shared links</span>
            </button>
          )}
        </nav>
      </div>

      <div className="relative z-10 bd-card p-4 flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="bd-font-body text-[12px] font-semibold text-[var(--bansify-on-surface)] tracking-[0.3px]">Storage</span>
            <span className="bd-font-mono text-[12px] bd-on-variant tabular-nums">
              {usedLabel} / {limitLabel}
            </span>
          </div>
          <div className="bd-progress h-1.5 w-full" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Storage used">
            <div className="bd-progress-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
        <button type="button" onClick={onOpenSettings} aria-label="Open settings" className="flex items-center gap-2 min-w-0 rounded-2xl px-2 py-2 -mx-2 hover:bg-[var(--bansify-surface-container-high)] transition-colors duration-[120ms] text-left bd-focus">
          <PlusAvatarFrame active={showRing}>
            <ScallopBadge pastel="primary" size={showRing ? 34 : 36}>
              {userAvatarUrl ? (
                <img src={userAvatarUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover rounded-full" />
              ) : (
                <span className="bd-font-body text-[12px] font-semibold text-[var(--bansify-on-primary-container)]">{userInitial}</span>
              )}
            </ScallopBadge>
          </PlusAvatarFrame>
          <div className="min-w-0 flex flex-col flex-1">
            <span className="inline-flex items-center gap-1 min-w-0 max-w-full">
              <span className="bd-font-headline text-[15px] leading-5 font-medium text-[var(--bansify-on-surface)] truncate">{userName}</span>
              {hasVerifiedBadge && <VerifiedTick size={15} />}
            </span>
            {userEmail ? (
              <span className="bd-font-body text-[13px] leading-[18px] bd-on-variant truncate">{userEmail}</span>
            ) : null}
          </div>
          <span className="material-symbols-outlined icon-md bd-on-variant shrink-0">settings</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="h-full w-full flex overflow-hidden bd-canvas">
      {/* Desktop sidebar */}
      <aside
        aria-label="Drive navigation"
        className="hidden lg:flex w-80 shrink-0 h-full flex-col justify-between gap-6 p-6 relative overflow-hidden bd-surface-low border-r bd-outline"
      >
        {drawerContent}
      </aside>

      {/* Mobile drawer overlay */}
      {open && (
        <div className="lg:hidden fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Drive navigation">
          <button type="button" aria-label="Close navigation" onClick={onClose} className="absolute inset-0 bg-black/50 backdrop-blur-[2px] cursor-default" />
          <aside className="absolute inset-y-0 left-0 w-80 max-w-[85vw] flex flex-col justify-between gap-6 p-5 relative overflow-hidden bd-surface-low rounded-r-3xl shadow-2xl animate-fade-in">
            {drawerContent}
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">{children}</div>
    </div>
  );
}
