import { useEffect, useState } from "react";
import type { ShareRecord } from "../../types";
import { formatBytes } from "../../lib/manifest";
import { listMyShares, revokeShortShare, updateShortShare } from "../../lib/driveSharesApi";

interface SharedLinksTabProps {
  authuser?: number;
  onSelectHash?: (hash: string) => void;
}

export function SharedLinksTab({ authuser = 0, onSelectHash }: SharedLinksTabProps) {
  const [loading, setLoading] = useState(true);
  const [shares, setShares] = useState<ShareRecord[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const reloadShares = async () => {
    setLoading(true);
    setError(null);
    const res = await listMyShares(authuser);
    if (res.ok) {
      setShares(res.shares);
      setNowMs(Date.now());
    } else {
      setError(res.error || "Sign in with Bansify Account to manage your shared links.");
    }
    setLoading(false);
  };

  useEffect(() => {
    let active = true;
    listMyShares(authuser).then((res) => {
      if (!active) return;
      if (res.ok) {
        setShares(res.shares);
        setNowMs(Date.now());
        setError(null);
      } else {
        setError(res.error || "Sign in with Bansify Account to manage your shared links.");
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [authuser]);

  const handleRevoke = async (id: string) => {
    setBusyId(id);
    const res = await revokeShortShare(id, authuser);
    if (res.ok) {
      setShares((prev) => prev.filter((s) => s.id !== id));
    } else {
      setError(res.error || "Failed to revoke share link.");
    }
    setBusyId(null);
  };

  const handleExtend7d = async (id: string) => {
    setBusyId(id);
    const res = await updateShortShare(id, { ttlSeconds: 604800 }, authuser);
    if (res.ok) {
      await reloadShares();
    } else {
      setError(res.error || "Failed to extend share expiration.");
    }
    setBusyId(null);
  };

  const handleCopy = async (id: string) => {
    await navigator.clipboard.writeText(`${window.location.origin}/s/${id}`);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  if (loading) {
    return <p className="text-xs text-[var(--bansify-on-surface-variant)] py-6 text-center">Loading your shared links...</p>;
  }

  if (error) {
    return (
      <div className="p-3.5 rounded-2xl bg-[var(--bansify-error-container)] text-xs text-[var(--bansify-on-error-container)] font-medium">
        {error}
      </div>
    );
  }

  if (shares.length === 0) {
    return (
      <p className="text-xs text-[var(--bansify-on-surface-variant)] py-6 text-center">
        You have no active shared links yet. Right-click any file and choose Share to create one.
      </p>
    );
  }

  return (
    <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
      {shares.map((s) => {
        const isExpired = s.expiresAt ? new Date(s.expiresAt).getTime() <= nowMs : false;
        const limitReached = s.maxDownloads != null && s.downloads >= s.maxDownloads;
        return (
          <div
            key={s.id}
            className="p-3 rounded-2xl bg-[var(--bansify-surface-container)] border border-[var(--bansify-outline-variant)]/25 flex flex-col gap-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--bansify-on-surface)] truncate" title={s.fileName}>
                  {s.fileName}
                </p>
                <p className="text-[10px] text-[var(--bansify-on-surface-variant)] font-mono mt-0.5">
                  {formatBytes(s.sizeBytes)} • {s.downloads}
                  {s.maxDownloads != null ? `/${s.maxDownloads}` : ""} views
                  {s.hasPassword ? " • Protected" : ""}
                  {isExpired ? " • Expired" : limitReached ? " • Limit reached" : ""}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {onSelectHash && (
                  <button
                    type="button"
                    onClick={() => onSelectHash(s.id)}
                    className="px-2 py-1 rounded-lg bg-[var(--bansify-surface-container-high)] text-[10px] font-semibold cursor-pointer"
                  >
                    Open
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleCopy(s.id)}
                  className="px-2 py-1 rounded-lg bg-[var(--bansify-primary-container)] text-[var(--bansify-on-primary-container)] text-[10px] font-semibold cursor-pointer"
                >
                  {copiedId === s.id ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between text-[10px] pt-1 border-t border-[var(--bansify-outline-variant)]/15">
              <span className="font-mono text-[var(--bansify-primary)]">{s.id}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busyId === s.id}
                  onClick={() => void handleExtend7d(s.id)}
                  className="text-[var(--bansify-primary)] font-semibold hover:underline cursor-pointer disabled:opacity-50"
                >
                  +7 Days
                </button>
                <button
                  type="button"
                  disabled={busyId === s.id}
                  onClick={() => void handleRevoke(s.id)}
                  className="text-[var(--bansify-error)] font-semibold hover:underline cursor-pointer disabled:opacity-50"
                >
                  Revoke
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
