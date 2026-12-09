import type { DriveFile } from "../../types";
import { formatBytes } from "../../lib/manifest";
import { FileIcon } from "./FileIcon";

interface PreviewHeaderBarProps {
  file: DriveFile;
  ext: string;
  fileDateStr: string;
  hasPrev: boolean;
  hasNext: boolean;
  onPrevFile?: () => void;
  onNextFile?: () => void;
  showFileInfo: boolean;
  onToggleFileInfo: () => void;
  isLiked: boolean;
  onToggleLike?: () => void;
  onOpenMoveCopy?: () => void;
  onDownload?: () => void | Promise<void>;
  onClose: () => void;
}

export function PreviewHeaderBar({
  file,
  ext,
  fileDateStr,
  hasPrev,
  hasNext,
  onPrevFile,
  onNextFile,
  showFileInfo,
  onToggleFileInfo,
  isLiked,
  onToggleLike,
  onOpenMoveCopy,
  onDownload,
  onClose,
}: PreviewHeaderBarProps) {
  return (
    <>
      <div className="relative z-30 shrink-0 h-14 sm:h-[3.5rem] px-3 sm:px-4 flex items-center gap-3 bg-[#0a0a0a]/95 border-b border-white/[0.06] select-none backdrop-blur-md">
        <button onClick={onClose} className="w-9 h-9 shrink-0 rounded-full bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center transition-all duration-200 active:scale-90 cursor-pointer" title="Close (Esc)">
          ‹
        </button>
        <div className="w-8 h-8 rounded-lg bg-white/[0.06] items-center justify-center shrink-0 hidden sm:flex">
          <FileIcon fileName={file.name} className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1 flex flex-col justify-center overflow-hidden">
          <h3 className="font-semibold text-white/95 truncate text-xs sm:text-sm leading-tight">{file.name}</h3>
          <p className="text-[10px] text-white/40 font-medium truncate mt-0.5 leading-tight">
            {formatBytes(file.size)} <span className="hidden sm:inline">• {fileDateStr}</span>
            {file.uploaderName && <span className="hidden md:inline"> • {file.uploaderName}</span>}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {hasPrev && (
            <button onClick={onPrevFile} className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white/75 flex items-center justify-center cursor-pointer" title="Previous file ([)">‹</button>
          )}
          {hasNext && (
            <button onClick={onNextFile} className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white/75 flex items-center justify-center cursor-pointer" title="Next file (])">›</button>
          )}
          <button onClick={onToggleFileInfo} className={`w-9 h-9 rounded-full flex items-center justify-center transition-all duration-200 cursor-pointer ${showFileInfo ? "bg-[var(--bansify-primary-container)]/25 text-[var(--bansify-inverse-primary)]" : "bg-white/[0.08] hover:bg-white/[0.15] text-white/60 hover:text-white/90"}`} title="File Info">ⓘ</button>
          {onToggleLike && (
            <button onClick={onToggleLike} className={`w-9 h-9 rounded-full flex items-center justify-center transition-all duration-200 cursor-pointer ${isLiked ? "bg-yellow-500/25 text-yellow-400" : "bg-white/[0.08] hover:bg-white/[0.15] text-white/60 hover:text-white/90"}`} title="Favourite">★</button>
          )}
          {onOpenMoveCopy && (
            <button onClick={onOpenMoveCopy} className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-[var(--bansify-primary-container)]/25 text-white/60 hover:text-[var(--bansify-inverse-primary)] flex items-center justify-center transition-all duration-200 cursor-pointer" title="Move or Copy File">⇄</button>
          )}
          {onDownload && (
            <button onClick={() => void onDownload()} className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-[var(--bansify-primary-container)]/25 text-white/60 hover:text-[var(--bansify-inverse-primary)] flex items-center justify-center transition-all duration-200 cursor-pointer" title="Download">↓</button>
          )}
          <button onClick={onClose} className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-red-500/25 text-white/60 hover:text-red-400 flex items-center justify-center transition-all duration-200 cursor-pointer" title="Close">✕</button>
        </div>
      </div>

      {showFileInfo && (
        <div className="absolute right-4 top-16 z-40 bg-[#1a1a1e] border border-white/10 rounded-xl p-4 w-64 shadow-2xl animate-spring-in text-left space-y-3">
          <p className="text-[10px] uppercase tracking-widest text-white/40 font-bold">File Details</p>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between"><span className="text-white/50">Name</span><span className="text-white/90 font-medium truncate ml-3 text-right max-w-[140px]">{file.name}</span></div>
            <div className="flex justify-between"><span className="text-white/50">Size</span><span className="text-white/90 font-medium">{formatBytes(file.size)}</span></div>
            <div className="flex justify-between"><span className="text-white/50">Date</span><span className="text-white/90 font-medium">{fileDateStr}</span></div>
            <div className="flex justify-between"><span className="text-white/50">Extension</span><span className="text-white/90 font-medium">.{ext}</span></div>
            {file.mimeType && <div className="flex justify-between"><span className="text-white/50">MIME</span><span className="text-white/90 font-medium truncate ml-3 text-right max-w-[140px]">{file.mimeType}</span></div>}
            <div className="flex justify-between"><span className="text-white/50">ID</span><span className="text-white/90 font-mono text-[10px]">{file.id}</span></div>
          </div>
        </div>
      )}
    </>
  );
}
