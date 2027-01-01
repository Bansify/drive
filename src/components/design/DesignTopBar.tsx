import { useEffect, useRef, useState } from "react";
import { ScallopBadge, ScallopWatermark } from "./ScallopBadge";
import { PlusAvatarFrame } from "../ui/PlusBadge";

export type DriveChipId = "all" | "folders" | "docs" | "media" | "starred";

const CHIPS: { id: DriveChipId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "folders", label: "Folders" },
  { id: "docs", label: "Docs" },
  { id: "media", label: "Media" },
  { id: "starred", label: "Starred" },
];

interface DesignTopBarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  /** Title for the context bar ("My Drive", folder name, …) */
  title: string;
  subtitle: string;
  /** When set, shows a back button instead of the avatar-side menu (folder view). */
  onBack?: () => void;
  onMenuClick: () => void;
  onAvatarClick: () => void;
  userAvatarUrl?: string | null;
  userInitial: string;
  hasPlus?: boolean;
  activeChip: DriveChipId;
  onChipChange: (chip: DriveChipId) => void;
  /** Hide the chip row (folder view). */
  showChips?: boolean;
}

/**
 * Design-system top chrome for Drive (apps/drive/my-drive):
 * expressive search pill with scalloped menu/avatar buttons,
 * page context bar (cloud badge + title + layout toggle) and filter chips.
 */
export function DesignTopBar(props: DesignTopBarProps) {
  const {
    searchQuery, onSearchChange, title, subtitle, onBack, onMenuClick,
    onAvatarClick, userAvatarUrl, userInitial, hasPlus = false, activeChip, onChipChange, showChips = true,
  } = props;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [searchFocused, setSearchFocused] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="relative z-10 bd-canvas overflow-hidden">
      <ScallopWatermark />
      <div className="relative px-4 sm:px-6 lg:px-8 pt-4 pb-3 flex flex-col gap-4">
        {/* Search pill */}
        <form role="search" onSubmit={(e) => e.preventDefault()} className={`bd-search w-full flex items-center gap-2 pl-1.5 pr-1.5 py-1.5 ${searchFocused ? "" : ""}`}>
          <button
            type="button"
            onClick={onMenuClick}
            aria-label="Open Drive navigation"
            className="lg:hidden relative inline-flex items-center justify-center w-10 h-10 shrink-0 text-[var(--bansify-on-surface)] hover:opacity-80 transition-opacity duration-[120ms]"
          >
            <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full text-[var(--bansify-surface-container-high)]"><path fill="currentColor" d="M50,4 C57,4 60,11 67,13 C74,15 80,10 85,17 C90,24 86,31 89,38 C92,45 97,47 96,54 C95,61 88,63 85,70 C82,77 86,83 80,88 C74,93 67,89 60,92 C53,95 51,98 44,96 C37,94 36,88 29,86 C22,84 16,88 11,82 C6,76 10,69 7,62 C4,55 2,52 4,45 C6,38 12,37 14,30 C16,23 11,17 18,12 C25,7 32,11 39,8 C46,5 43,4 50,4 Z"/></svg>
            <span className="material-symbols-outlined icon-md relative z-10">menu</span>
          </button>
          <span className="material-symbols-outlined icon-md bd-on-variant hidden sm:inline-block">search</span>
          <input
            ref={inputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            aria-label="Search in Drive"
            placeholder="Search in Drive"
            className="w-full bg-transparent border-0 p-0 h-10 text-[14px] leading-5 bd-font-body text-[var(--bansify-on-surface)] placeholder:text-[var(--bansify-on-surface-variant)] focus:ring-0 focus:outline-none"
          />
          {searchQuery && (
            <button type="button" aria-label="Clear search" onClick={() => onSearchChange("")} className="inline-flex items-center justify-center w-9 h-9 rounded-full bd-on-variant hover:text-[var(--bansify-on-surface)]">
              <span className="material-symbols-outlined icon-md">close</span>
            </button>
          )}
          <button type="button" onClick={onAvatarClick} aria-label="Account and settings" className="relative inline-flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity duration-[120ms] cursor-pointer">
            <PlusAvatarFrame active={hasPlus}>
              <ScallopBadge pastel="primary" size={hasPlus ? 32 : 36}>
                {userAvatarUrl ? (
                  <img src={userAvatarUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover rounded-full" />
                ) : (
                  <span className="bd-font-body text-[12px] font-semibold">{userInitial}</span>
                )}
              </ScallopBadge>
            </PlusAvatarFrame>
          </button>
        </form>

        {/* Page context bar */}
        <div className="flex items-center justify-between gap-4 px-1">
          <div className="flex items-center gap-4 min-w-0">
            {onBack ? (
              <button type="button" onClick={onBack} aria-label="Back to My Drive" className="relative inline-flex items-center justify-center w-10 h-10 shrink-0 text-[var(--bansify-on-surface)] hover:opacity-80 transition-opacity">
                <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full text-[var(--bansify-surface-container)]"><path fill="currentColor" d="M50,4 C57,4 60,11 67,13 C74,15 80,10 85,17 C90,24 86,31 89,38 C92,45 97,47 96,54 C95,61 88,63 85,70 C82,77 86,83 80,88 C74,93 67,89 60,92 C53,95 51,98 44,96 C37,94 36,88 29,86 C22,84 16,88 11,82 C6,76 10,69 7,62 C4,55 2,52 4,45 C6,38 12,37 14,30 C16,23 11,17 18,12 C25,7 32,11 39,8 C46,5 43,4 50,4 Z"/></svg>
                <span className="material-symbols-outlined icon-md relative z-10">arrow_back</span>
              </button>
            ) : (
              <ScallopBadge pastel="cyan" size={40} icon="cloud" />
            )}
            <div className="min-w-0 flex flex-col">
              <h1 className="bd-font-headline text-[22px] leading-7 font-medium text-[var(--bansify-on-surface)] truncate">{title}</h1>
              <p className="bd-font-body text-[13px] leading-[18px] bd-on-variant truncate">{subtitle}</p>
            </div>
          </div>
        </div>

        {/* Filter chips */}
        {showChips && (
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 -mx-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Content filter">
          {CHIPS.map((chip) => {
            const active = activeChip === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChipChange(chip.id)}
                className={`bd-pill bd-focus shrink-0 px-4 py-2 ${active ? "bd-chip-active" : "bd-chip"}`}
              >
                <span className="bd-font-body text-[12px] font-semibold tracking-[0.3px]">{chip.label}</span>
              </button>
            );
          })}
        </div>
        )}
      </div>
    </header>
  );
}
