import { useMemo, useState } from "react";
import type { TelegramClient } from "@mtcute/web";
import type { DriveConfig, DriveFile, TopicFolder } from "../../types";
import { formatBytes } from "../../lib/manifest";
import { computeStorageBreakdown, findDuplicateFiles, findOrphanedChunkMessageIds } from "../../lib/driveOrganizer";
import { getActiveEncryptionPassphrase, setActiveEncryptionPassphrase } from "../../lib/cryptoChunks";
import { APP_VERSION } from "../../config/telegram";

interface StorageDiagnosticsPanelProps {
  client?: TelegramClient | null;
  driveConfig?: DriveConfig | null;
  topics?: TopicFolder[];
  allFiles: DriveFile[];
  onDeleteFilesBatch?: (files: DriveFile[]) => Promise<boolean>;
  triggerToast?: (msg: string, type?: "success" | "error" | "info") => void;
}

export function StorageDiagnosticsPanel({
  client,
  driveConfig,
  topics = [],
  allFiles,
  onDeleteFilesBatch,
  triggerToast,
}: StorageDiagnosticsPanelProps) {
  const [passphrase, setPassphrase] = useState(() => getActiveEncryptionPassphrase() || "");
  const [scanningOrphans, setScanningOrphans] = useState(false);
  const [orphanIds, setOrphanIds] = useState<number[] | null>(null);
  const [copiedDiag, setCopiedDiag] = useState(false);

  const breakdown = useMemo(() => computeStorageBreakdown(allFiles), [allFiles]);
  const duplicates = useMemo(() => findDuplicateFiles(allFiles), [allFiles]);
  const totalReclaimable = useMemo(
    () => duplicates.reduce((sum, g) => sum + g.reclaimableBytes, 0),
    [duplicates]
  );

  const handleSavePassphrase = () => {
    setActiveEncryptionPassphrase(passphrase);
    triggerToast?.(
      passphrase.trim()
        ? "Client-side E2EE passphrase active for uploads & downloads in this session."
        : "Client-side upload encryption disabled.",
      "info"
    );
  };

  const handleScanOrphans = async () => {
    if (!client || !driveConfig) return;
    setScanningOrphans(true);
    try {
      const history = await client.getHistory(Number(driveConfig.chatId), { limit: 250 });
      const mapped = history.map((m: any) => ({
        id: m.id,
        text: typeof m.text === "string" ? m.text : typeof m.message === "string" ? m.message : "",
        fileName: m.media?.fileName || m.document?.fileName || undefined,
      }));
      const ids = findOrphanedChunkMessageIds(mapped);
      setOrphanIds(ids);
      triggerToast?.(
        ids.length > 0 ? `Found ${ids.length} orphaned chunk messages.` : "No orphaned chunks found.",
        "info"
      );
    } catch {
      triggerToast?.("Failed to scan Telegram history for orphaned chunks.", "error");
    } finally {
      setScanningOrphans(false);
    }
  };

  const handlePurgeOrphans = async () => {
    if (!client || !driveConfig || !orphanIds?.length) return;
    try {
      await client.deleteMessagesById(Number(driveConfig.chatId), orphanIds);
      setOrphanIds([]);
      triggerToast?.(`Deleted ${orphanIds.length} orphaned chunk messages.`, "success");
    } catch {
      triggerToast?.("Failed to delete orphaned chunks.", "error");
    }
  };

  const handleCleanDuplicates = async () => {
    if (!onDeleteFilesBatch || duplicates.length === 0) return;
    const redundant = duplicates.flatMap((g) => g.files.slice(1));
    const ok = await onDeleteFilesBatch(redundant);
    triggerToast?.(
      ok ? `Removed ${redundant.length} duplicate file(s).` : "Failed to remove some duplicates.",
      ok ? "success" : "error"
    );
  };

  const handleCopyDiagnostics = async () => {
    const report = {
      appVersion: APP_VERSION,
      timestamp: new Date().toISOString(),
      online: typeof navigator !== "undefined" ? navigator.onLine : true,
      hasServiceWorker: typeof navigator !== "undefined" && Boolean(navigator.serviceWorker?.controller),
      driveGroupConfigured: Boolean(driveConfig?.chatId),
      topicCount: topics.length,
      indexedFiles: allFiles.length,
      indexedBytes: breakdown.totalBytes,
      duplicateGroups: duplicates.length,
      e2eeSessionActive: Boolean(getActiveEncryptionPassphrase()),
    };
    await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
    setCopiedDiag(true);
    setTimeout(() => setCopiedDiag(false), 2000);
  };

  return (
    <div className="space-y-5 pr-4">
      <div>
        <h2 className="text-lg font-bold text-[var(--bansify-on-surface)] tracking-tight">
          Storage &amp; Security
        </h2>
        <p className="text-xs text-[var(--bansify-on-surface-variant)] mt-0.5">
          Analyze category storage, clean duplicates/orphans, configure E2EE, and export safe diagnostics.
        </p>
      </div>

      <div className="p-4 rounded-2xl bg-[var(--bansify-surface-container)] border border-[var(--bansify-outline-variant)]/20 space-y-2.5">
        <div className="flex items-center justify-between text-xs font-semibold">
          <span>Category Breakdown</span>
          <span className="font-mono">{formatBytes(breakdown.totalBytes)}</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {breakdown.categories.map((c) => (
            <div key={c.category} className="p-2.5 rounded-xl bg-[var(--bansify-surface-container-lowest)] border border-[var(--bansify-outline-variant)]/15">
              <p className="text-[11px] font-semibold text-[var(--bansify-on-surface)]">{c.label}</p>
              <p className="text-[10px] font-mono text-[var(--bansify-on-surface-variant)]">
                {c.count} • {formatBytes(c.bytes)}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="p-4 rounded-2xl bg-[var(--bansify-surface-container)] border border-[var(--bansify-outline-variant)]/20 space-y-2.5">
        <p className="text-xs font-bold text-[var(--bansify-on-surface)]">Client-Side AES-256-GCM Upload Encryption</p>
        <p className="text-[11px] text-[var(--bansify-on-surface-variant)]">
          Optional session passphrase encrypts file chunks locally before sending to Telegram.
        </p>
        <div className="flex gap-2">
          <input
            type="password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="Optional session passphrase (empty = off)"
            className="flex-1 px-3 py-2 rounded-xl bg-[var(--bansify-surface-container-lowest)] border border-[var(--bansify-outline-variant)] text-xs"
          />
          <button type="button" onClick={handleSavePassphrase} className="bd-pill bd-pill-cyan px-4 py-2 text-xs font-semibold cursor-pointer">
            Apply
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-3.5 rounded-2xl bg-[var(--bansify-surface-container)] border border-[var(--bansify-outline-variant)]/20 space-y-2">
          <p className="text-xs font-bold">Duplicate Files ({duplicates.length})</p>
          <p className="text-[11px] text-[var(--bansify-on-surface-variant)]">
            {totalReclaimable > 0 ? `Reclaimable: ${formatBytes(totalReclaimable)}` : "No duplicate files detected."}
          </p>
          {duplicates.length > 0 && onDeleteFilesBatch && (
            <button type="button" onClick={() => void handleCleanDuplicates()} className="bd-pill bd-pill-ghost px-3 py-1.5 text-xs font-semibold cursor-pointer">
              Remove older copies
            </button>
          )}
        </div>

        <div className="p-3.5 rounded-2xl bg-[var(--bansify-surface-container)] border border-[var(--bansify-outline-variant)]/20 space-y-2">
          <p className="text-xs font-bold">Orphaned Chunk Scavenger</p>
          <p className="text-[11px] text-[var(--bansify-on-surface-variant)]">
            {orphanIds === null ? "Scan recent Telegram history for unlinked chunks." : `${orphanIds.length} orphaned chunk(s) found.`}
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => void handleScanOrphans()} disabled={scanningOrphans || !client || !driveConfig} className="bd-pill bd-pill-ghost px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50">
              {scanningOrphans ? "Scanning..." : "Scan"}
            </button>
            {orphanIds && orphanIds.length > 0 && (
              <button type="button" onClick={() => void handlePurgeOrphans()} className="bd-pill bd-pill-cyan px-3 py-1.5 text-xs font-semibold cursor-pointer">
                Purge ({orphanIds.length})
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between pt-2 border-t border-[var(--bansify-outline-variant)]/20">
        <span className="text-[11px] text-[var(--bansify-on-surface-variant)]">Export anonymized debug summary</span>
        <button type="button" onClick={() => void handleCopyDiagnostics()} className="bd-pill bd-pill-ghost px-4 py-1.5 text-xs font-semibold cursor-pointer">
          {copiedDiag ? "Copied!" : "Copy Diagnostics"}
        </button>
      </div>
    </div>
  );
}
