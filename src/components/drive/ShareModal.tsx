import { useState } from "react";
import type { DriveFile, DriveConfig } from "../../types";
import { formatBytes } from "../../lib/manifest";
import { createShortShareAdvanced } from "../../lib/driveSharesApi";
import { generateQrDataUrl } from "../../lib/qrCode";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";

interface ShareModalProps {
  file: DriveFile | null;
  bundleFiles?: DriveFile[];
  driveConfig: DriveConfig | null;
  onClose: () => void;
  authuser?: number;
}

const EXPIRY_OPTIONS = [
  { label: "Never", value: 0 },
  { label: "1 Hour", value: 3600 },
  { label: "24 Hours", value: 86400 },
  { label: "7 Days", value: 604800 },
];

const DOWNLOAD_LIMIT_OPTIONS = [
  { label: "Unlimited", value: 0 },
  { label: "1 Download", value: 1 },
  { label: "5 Downloads", value: 5 },
  { label: "25 Downloads", value: 25 },
];

export function ShareModal({
  file,
  bundleFiles,
  driveConfig,
  onClose,
  authuser = 0,
}: ShareModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareHash, setShareHash] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);
  const [ttlSeconds, setTtlSeconds] = useState<number>(0);
  const [maxDownloads, setMaxDownloads] = useState<number>(0);
  const [passcode, setPasscode] = useState<string>("");
  const [activeTab, setActiveTab] = useState<"share" | "qr">("share");

  if (!file && (!bundleFiles || bundleFiles.length === 0)) return null;

  const isBundle = Boolean(bundleFiles && bundleFiles.length > 1);
  const primaryFile = file || bundleFiles![0];
  const totalSize = isBundle
    ? bundleFiles!.reduce((sum, f) => sum + (f.size || 0), 0)
    : primaryFile.size;
  const displayName = isBundle ? `${bundleFiles!.length} shared items` : primaryFile.name;

  const handleGenerateShare = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await createShortShareAdvanced(
        {
          chatId: driveConfig?.chatId || "",
          file: { ...primaryFile, chatId: driveConfig?.chatId },
          ...(isBundle ? { files: bundleFiles!.map((f) => ({ ...f, chatId: driveConfig?.chatId })) } : {}),
          fileName: displayName,
          ttlSeconds,
          maxDownloads: maxDownloads > 0 ? maxDownloads : null,
          ...(passcode.trim() ? { passcode: passcode.trim() } : {}),
          senderInfo: "Bansify Drive User",
        },
        authuser
      );

      if (res.ok && (res.id || res.hash || res.fullToken)) {
        setShareHash(res.id || res.hash || res.fullToken || null);
      } else {
        setError(res.error || "Failed to generate share link");
      }
    } catch (err: any) {
      setError(err?.message || "Failed to connect to file sharing service");
    } finally {
      setLoading(false);
    }
  };

  const getShareLink = () => {
    if (!shareHash) return "";
    return `${window.location.origin}/s/${shareHash}`;
  };

  const handleCopyLink = () => {
    void navigator.clipboard.writeText(getShareLink());
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyHash = () => {
    if (shareHash) {
      void navigator.clipboard.writeText(shareHash);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 2000);
    }
  };

  const qrCodeDataUrl = shareHash ? generateQrDataUrl(getShareLink()) : "";

  return (
    <Modal open={true} onClose={onClose} title="File Sharing">
      <div className="space-y-4 select-none">
        <div className="p-3.5 rounded-2xl bg-[var(--bansify-surface-container)] border border-[var(--bansify-outline-variant)]/20 flex items-center justify-between">
          <div className="min-w-0 pr-3">
            <p className="text-xs font-bold text-[var(--bansify-on-surface)] truncate" title={displayName}>
              {displayName}
            </p>
            <p className="text-[11px] font-medium text-[var(--bansify-on-surface-variant)] mt-0.5">
              Size: {formatBytes(totalSize)}
            </p>
          </div>
          <span className="px-2.5 py-1 text-[10px] font-mono font-semibold uppercase bg-[var(--bansify-primary-container)] text-[var(--bansify-on-primary-container)] rounded-xl shrink-0">
            {isBundle ? "bundle" : primaryFile.name.split(".").pop() || "file"}
          </span>
        </div>

        {!shareHash && (
          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-widest text-[var(--bansify-on-surface-variant)]">
                Expiration
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {EXPIRY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTtlSeconds(opt.value)}
                    className={`py-2 px-3 rounded-full text-xs font-medium transition-all cursor-pointer ${
                      ttlSeconds === opt.value
                        ? "bg-[var(--bansify-primary)] text-[var(--bansify-on-primary)] font-semibold"
                        : "bg-[var(--bansify-surface-container-high)] text-[var(--bansify-on-surface)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-widest text-[var(--bansify-on-surface-variant)]">
                Download Limit
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {DOWNLOAD_LIMIT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setMaxDownloads(opt.value)}
                    className={`py-2 px-3 rounded-full text-xs font-medium transition-all cursor-pointer ${
                      maxDownloads === opt.value
                        ? "bg-[var(--bansify-primary)] text-[var(--bansify-on-primary)] font-semibold"
                        : "bg-[var(--bansify-surface-container-high)] text-[var(--bansify-on-surface)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-widest text-[var(--bansify-on-surface-variant)]">
                Optional Passcode
              </label>
              <input
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Leave blank for open link"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bansify-surface-container-lowest)] border border-[var(--bansify-outline-variant)] text-xs text-[var(--bansify-on-surface)]"
              />
            </div>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-2xl bg-[var(--bansify-error-container)] text-xs text-[var(--bansify-on-error-container)] font-medium">
            {error}
          </div>
        )}

        {shareHash ? (
          <div className="space-y-4 animate-scale-in">
            <div className="flex bg-[var(--bansify-surface-container-high)] p-1 rounded-full border border-[var(--bansify-outline-variant)]/20">
              <button
                type="button"
                onClick={() => setActiveTab("share")}
                className={`flex-1 py-2 rounded-full text-xs font-medium transition-all cursor-pointer ${
                  activeTab === "share"
                    ? "bg-[var(--bansify-surface-container-lowest)] text-[var(--bansify-primary)] font-semibold"
                    : "text-[var(--bansify-on-surface-variant)]"
                }`}
              >
                Share Link &amp; Token
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("qr")}
                className={`flex-1 py-2 rounded-full text-xs font-medium transition-all cursor-pointer ${
                  activeTab === "qr"
                    ? "bg-[var(--bansify-surface-container-lowest)] text-[var(--bansify-primary)] font-semibold"
                    : "text-[var(--bansify-on-surface-variant)]"
                }`}
              >
                Local QR Code
              </button>
            </div>

            {activeTab === "share" && (
              <div className="p-4 rounded-2xl bg-[var(--bansify-surface-container)] border border-[var(--bansify-outline-variant)]/30 space-y-3.5">
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-widest text-[var(--bansify-primary)]">
                    Share Token ID
                  </span>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 mt-1">
                    <code className="flex-grow p-2.5 rounded-xl bg-[var(--bansify-surface-container-lowest)] border border-[var(--bansify-primary)]/30 text-xs font-mono text-[var(--bansify-primary)] font-semibold text-center select-all">
                      {shareHash}
                    </code>
                    <Button variant="primary" size="sm" onClick={handleCopyHash} className="shrink-0">
                      {copiedHash ? "Copied!" : "Copy ID"}
                    </Button>
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--bansify-outline-variant)]/20">
                  <span className="text-[10px] font-semibold uppercase tracking-widest text-[var(--bansify-on-surface-variant)]">
                    Direct Web Link
                  </span>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 mt-1">
                    <input
                      type="text"
                      readOnly
                      value={getShareLink()}
                      className="flex-grow px-3.5 py-2.5 rounded-xl bg-[var(--bansify-surface-container-lowest)] border border-[var(--bansify-outline-variant)] text-xs font-mono text-[var(--bansify-on-surface)] select-all"
                    />
                    <Button variant="primary" size="sm" onClick={handleCopyLink} className="shrink-0">
                      {copiedLink ? "Copied!" : "Copy Link"}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "qr" && (
              <div className="p-4 rounded-2xl bg-[var(--bansify-surface-container)] border border-[var(--bansify-outline-variant)]/20 flex flex-col items-center justify-center gap-3">
                <img
                  src={qrCodeDataUrl}
                  alt="Share Link QR Code"
                  className="w-44 h-44 rounded-xl border border-[var(--bansify-outline-variant)]/30 p-2 bg-white"
                />
                <p className="text-xs text-[var(--bansify-on-surface-variant)] font-medium text-center">
                  Generated locally in your browser. Zero external server requests.
                </p>
              </div>
            )}

            <a
              href={`https://t.me/share/url?url=${encodeURIComponent(getShareLink())}&text=${encodeURIComponent(`Check out this file on Bansify Drive: ${displayName}`)}`}
              target="_blank"
              rel="noreferrer"
              className="w-full py-3 rounded-full bg-[var(--bansify-tertiary)] text-[var(--bansify-on-tertiary)] text-xs font-semibold uppercase tracking-wider hover:brightness-95 transition-all flex items-center justify-center gap-2"
            >
              Share via Telegram
            </a>
          </div>
        ) : (
          <Button
            variant="primary"
            onClick={handleGenerateShare}
            disabled={loading}
            loading={loading}
            className="w-full justify-center"
            size="lg"
          >
            Generate Share Link &amp; Token
          </Button>
        )}
      </div>
    </Modal>
  );
}
