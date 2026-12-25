import { useState, useEffect, useRef, useCallback } from "react";
import type { DriveFile, DriveConfig, TopicFolder } from "../../types";
import { formatBytes } from "../../lib/manifest";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { BOT_USERNAME, DEFAULT_WORKER_URL } from "../../lib/bot";
import { buildSsoSignInUrl } from "../../lib/bansifySso";
import { fetchShortShareWithPasscode } from "../../lib/driveSharesApi";
import { SharedLinksTab } from "./SharedLinksTab";

interface ReceiveShareModalProps {
  initialHash?: string;
  workerUrl: string;
  driveConfig?: DriveConfig | null;
  topics?: TopicFolder[];
  activeFolderId?: number | null;
  authuser?: number;
  onClose: () => void;
  onSuccess?: (topicId?: number | null) => void;
}

function formatTtl(seconds: number): string {
  if (seconds <= 0) return "Never";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 24) {
    const days = Math.floor(hours / 24);
    return `${days} day${days > 1 ? "s" : ""}`;
  }
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes} min`;
}

export function ReceiveShareModal({
  initialHash = "",
  workerUrl,
  driveConfig,
  topics = [],
  activeFolderId,
  authuser = 0,
  onClose,
  onSuccess,
}: ReceiveShareModalProps) {
  const [modalTab, setModalTab] = useState<"redeem" | "manage">(initialHash ? "redeem" : "redeem");
  const [hash, setHash] = useState(initialHash);
  const [passcode, setPasscode] = useState("");
  const [requiresPassword, setRequiresPassword] = useState(false);
  const [lockedMeta, setLockedMeta] = useState<{ fileName?: string; sizeBytes?: number; ownerUsername?: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [sendingBotMsg, setSendingBotMsg] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [sharedFile, setSharedFile] = useState<DriveFile | null>(null);
  const [sharedBundle, setSharedBundle] = useState<DriveFile[] | null>(null);
  const [senderInfo, setSenderInfo] = useState<string | null>(null);
  const [ttlRemaining, setTtlRemaining] = useState<number | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<number | null>(
    activeFolderId ?? (topics.length > 0 ? topics[0].id : null)
  );
  const [isFolderDropdownOpen, setIsFolderDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const handleFetchFile = useCallback(async (targetHash: string, suppliedPasscode?: string) => {
    const cleanHash = targetHash.trim();
    if (!cleanHash) {
      setError("Please enter a valid share token hash or link.");
      return;
    }

    setLoading(true);
    setError(null);
    setSharedFile(null);
    setSharedBundle(null);
    setSuccessMsg(null);

    try {
      const d1Result = await fetchShortShareWithPasscode(cleanHash, suppliedPasscode);
      if (d1Result.ok && d1Result.data?.file) {
        setRequiresPassword(false);
        setLockedMeta(null);
        setSharedFile(d1Result.data.file);
        setSharedBundle(d1Result.data.files || null);
        setSenderInfo(d1Result.data.sender || "Bansify Drive User");
        setTtlRemaining(d1Result.ttlRemaining ?? -1);
        return;
      }
      if (d1Result.requiresPassword) {
        setRequiresPassword(true);
        setLockedMeta(d1Result.meta || null);
        if (suppliedPasscode) setError(d1Result.error || "Incorrect passcode.");
        return;
      }
      setRequiresPassword(false);
      setError(d1Result.error || "Share link not found or expired.");
    } catch (err: any) {
      setError(err?.message || "Failed to fetch shared file data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialHash) return;
    const timer = window.setTimeout(() => {
      void handleFetchFile(initialHash);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialHash, handleFetchFile]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsFolderDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const match =
        text.match(/\/s\/([A-Za-z0-9_-]{6,64})/) ||
        text.match(/share=([A-Za-z0-9_.-]{6,128})/) ||
        text.match(/([A-Za-z0-9_-]{6,64})/);
      const extractedHash = match ? match[1] : text.trim();
      if (extractedHash) {
        setHash(extractedHash);
        void handleFetchFile(extractedHash);
      }
    } catch {
      setError("Clipboard read permission denied.");
    }
  };

  const handleSendViaBot = async () => {
    const effectiveWorkerUrl = workerUrl?.trim() || DEFAULT_WORKER_URL;
    if (!hash || !effectiveWorkerUrl || !driveConfig?.chatId) {
      setError("Sign in to your Drive Vault first to import this shared file into your folder.");
      return;
    }

    setSendingBotMsg(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const cleanUrl = effectiveWorkerUrl.replace(/\/$/, "");
      const res = await fetch(`${cleanUrl}/api/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hash: hash.trim(),
          targetChatId: driveConfig.chatId,
          topicId: selectedTopicId,
        }),
      });
      if (res.status === 404) {
        setError("Bot-relay import (/api/send) is not enabled on this Drive Worker.");
        return;
      }
      const result = await res.json();
      if (result.ok) {
        const folderName = topics.find((t) => t.id === selectedTopicId)?.title || "your folder";
        setSuccessMsg(`Saved to "${folderName}" via @${BOT_USERNAME}!`);
        if (onSuccess) onSuccess(selectedTopicId);
        setTimeout(() => onClose(), 1500);
      } else {
        setError(result.error || "Failed to send file via Telegram Bot.");
      }
    } catch (err: any) {
      setError(err?.message || "Failed to send request to file sharing service.");
    } finally {
      setSendingBotMsg(false);
    }
  };

  const selectedTopicFolder = topics.find((t) => t.id === selectedTopicId) || topics[0];

  return (
    <Modal open={true} onClose={onClose} title="Shared Links">
      <div className="space-y-4 select-none">
        {driveConfig && (
          <div className="flex bg-[var(--bansify-surface-container-high)] p-1 rounded-full border border-[var(--bansify-outline-variant)]/20">
            <button
              type="button"
              onClick={() => setModalTab("redeem")}
              className={`flex-1 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
                modalTab === "redeem"
                  ? "bg-[var(--bansify-surface-container-lowest)] text-[var(--bansify-primary)] font-semibold"
                  : "text-[var(--bansify-on-surface-variant)]"
              }`}
            >
              Open Share Link
            </button>
            <button
              type="button"
              onClick={() => setModalTab("manage")}
              className={`flex-1 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
                modalTab === "manage"
                  ? "bg-[var(--bansify-surface-container-lowest)] text-[var(--bansify-primary)] font-semibold"
                  : "text-[var(--bansify-on-surface-variant)]"
              }`}
            >
              My Shared Links
            </button>
          </div>
        )}

        {modalTab === "manage" ? (
          <SharedLinksTab
            authuser={authuser}
            onSelectHash={(pickedHash) => {
              setHash(pickedHash);
              setModalTab("redeem");
              void handleFetchFile(pickedHash);
            }}
          />
        ) : (
          <>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-semibold uppercase tracking-widest text-[var(--bansify-on-surface-variant)]">
                  Share Token Hash or Link
                </label>
                <button
                  type="button"
                  onClick={handlePasteFromClipboard}
                  className="text-[11px] text-[var(--bansify-primary)] font-semibold hover:underline cursor-pointer"
                >
                  Paste
                </button>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <input
                  type="text"
                  value={hash}
                  onChange={(e) => setHash(e.target.value)}
                  placeholder="Paste token hash or /s/:id link..."
                  className="flex-grow px-4 py-2.5 rounded-xl bg-[var(--bansify-surface-container-lowest)] border border-[var(--bansify-outline-variant)] text-xs font-mono text-[var(--bansify-on-surface)]"
                />
                <Button
                  variant="primary"
                  onClick={() => void handleFetchFile(hash)}
                  disabled={loading || !hash.trim()}
                  loading={loading}
                  className="shrink-0 justify-center"
                >
                  Fetch
                </Button>
              </div>
            </div>

            {requiresPassword && (
              <div className="p-3.5 rounded-2xl bg-[var(--bansify-surface-container)] border border-[var(--bansify-outline-variant)]/30 space-y-2.5">
                <p className="text-xs font-semibold text-[var(--bansify-on-surface)]">
                  Protected Share{lockedMeta?.fileName ? `: ${lockedMeta.fileName}` : ""}
                </p>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Enter share passcode"
                    className="flex-1 px-3 py-2 rounded-xl bg-[var(--bansify-surface-container-lowest)] border border-[var(--bansify-outline-variant)] text-xs"
                  />
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => void handleFetchFile(hash, passcode)}
                    disabled={loading || !passcode.trim()}
                  >
                    Unlock
                  </Button>
                </div>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-2xl bg-[var(--bansify-error-container)] text-xs text-[var(--bansify-on-error-container)] font-medium">
                {error}
              </div>
            )}
            {successMsg && (
              <div className="p-3 rounded-2xl bg-success-container text-xs text-on-success-container font-medium">
                {successMsg}
              </div>
            )}

            {sharedFile && (
              <div className="space-y-4 animate-scale-in">
                <div className="p-4 rounded-2xl bg-[var(--bansify-surface-container)] border border-[var(--bansify-outline-variant)]/30 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-[var(--bansify-on-surface)] truncate">
                        {sharedBundle && sharedBundle.length > 1
                          ? `${sharedBundle.length} files shared`
                          : sharedFile.name}
                      </h3>
                      <p className="text-xs text-[var(--bansify-on-surface-variant)] mt-1">
                        Size: <strong>{formatBytes(sharedFile.size)}</strong> • Shared by:{" "}
                        <strong className="text-[var(--bansify-primary)]">{senderInfo}</strong>
                      </p>
                    </div>
                  </div>
                  {ttlRemaining !== null && ttlRemaining !== -1 && (
                    <div className="text-xs text-[var(--bansify-on-surface-variant)]">
                      Expires in {formatTtl(ttlRemaining)}
                    </div>
                  )}
                </div>

                {topics.length > 0 && driveConfig ? (
                  <>
                    <div className="space-y-2 relative" ref={dropdownRef}>
                      <label className="text-[10px] font-semibold uppercase tracking-widest text-[var(--bansify-on-surface-variant)]">
                        Save to Destination Folder
                      </label>
                      <button
                        type="button"
                        onClick={() => setIsFolderDropdownOpen(!isFolderDropdownOpen)}
                        className="w-full px-4 py-2.5 rounded-xl bg-[var(--bansify-surface-container-lowest)] border border-[var(--bansify-outline-variant)] text-xs font-semibold text-[var(--bansify-on-surface)] flex items-center justify-between cursor-pointer"
                      >
                        <span className="truncate">{selectedTopicFolder?.title || "Select Folder"}</span>
                        <span>▾</span>
                      </button>
                      {isFolderDropdownOpen && (
                        <div className="absolute left-0 right-0 bottom-full mb-2 z-50 bg-[var(--bansify-surface-container)] border border-[var(--bansify-outline-variant)]/30 rounded-2xl p-1.5 space-y-1 max-h-48 overflow-y-auto shadow-xl">
                          {topics.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => { setSelectedTopicId(t.id); setIsFolderDropdownOpen(false); }}
                              className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-left hover:bg-[var(--bansify-surface-container-high)] cursor-pointer"
                            >
                              {t.title}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <Button variant="primary" onClick={handleSendViaBot} disabled={sendingBotMsg} loading={sendingBotMsg} className="w-full justify-center" size="lg">
                      Save to Folder via Bot
                    </Button>
                  </>
                ) : (
                  <a
                    href={buildSsoSignInUrl(window.location.href)}
                    className="w-full py-3 rounded-xl bg-[var(--bansify-primary)] text-[var(--bansify-on-primary)] text-xs font-bold flex items-center justify-center gap-2"
                  >
                    Sign in with Bansify Account to Import File
                  </a>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
