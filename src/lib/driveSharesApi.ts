import type { DriveFile, ShareRecord } from "../types";
import { buildAuthHeaders, fetchBoundedApi } from "./bansifyBootstrap";

export interface CreateShareAdvancedPayload {
  chatId: string;
  file?: DriveFile;
  files?: DriveFile[];
  fileName?: string;
  ttlSeconds?: number;
  maxDownloads?: number | null;
  passcode?: string;
  senderInfo?: string;
}

export interface FetchShareDetailedResult {
  ok: boolean;
  requiresPassword?: boolean;
  meta?: {
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
    ownerUsername?: string;
  };
  ttlRemaining?: number;
  data?: {
    sender?: string;
    chatId?: string;
    file?: DriveFile;
    files?: DriveFile[];
  };
  error?: string;
}

export async function createShortShareAdvanced(
  payload: CreateShareAdvancedPayload,
  authuser = 0
): Promise<{
  ok: boolean;
  id?: string;
  hash?: string;
  fullToken?: string;
  shareUrl?: string;
  expiresAt?: string | null;
  maxDownloads?: number | null;
  hasPassword?: boolean;
  error?: string;
}> {
  try {
    const headers = buildAuthHeaders(authuser);
    headers["Content-Type"] = "application/json";
    const res = await fetchBoundedApi("/api/drive/shares", {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok) {
      return {
        ok: true,
        id: data.id,
        hash: data.hash || data.id,
        fullToken: data.fullToken || data.id,
        shareUrl: data.shareUrl,
        expiresAt: data.expiresAt ?? null,
        maxDownloads: data.maxDownloads ?? null,
        hasPassword: Boolean(data.hasPassword),
      };
    }
    return { ok: false, error: data?.message || data?.error || "Failed to create share link." };
  } catch {
    return { ok: false, error: "Network error while creating share link." };
  }
}

export async function listMyShares(authuser = 0): Promise<{
  ok: boolean;
  shares: ShareRecord[];
  error?: string;
}> {
  try {
    const headers = buildAuthHeaders(authuser);
    const res = await fetchBoundedApi("/api/drive/shares", {
      method: "GET",
      credentials: "include",
      headers,
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok && Array.isArray(data.shares)) {
      return { ok: true, shares: data.shares as ShareRecord[] };
    }
    return { ok: false, shares: [], error: data?.message || data?.error || "Failed to load shared links." };
  } catch {
    return { ok: false, shares: [], error: "Network error while loading shared links." };
  }
}

export async function updateShortShare(
  shareId: string,
  updates: { ttlSeconds?: number; maxDownloads?: number | null },
  authuser = 0
): Promise<{ ok: boolean; error?: string }> {
  try {
    const headers = buildAuthHeaders(authuser);
    headers["Content-Type"] = "application/json";
    const res = await fetchBoundedApi(`/api/drive/shares/${encodeURIComponent(shareId)}`, {
      method: "PATCH",
      credentials: "include",
      headers,
      body: JSON.stringify(updates),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok) return { ok: true };
    return { ok: false, error: data?.message || data?.error || "Failed to update share." };
  } catch {
    return { ok: false, error: "Network error while updating share." };
  }
}

export async function revokeShortShare(
  shareId: string,
  authuser = 0
): Promise<{ ok: boolean; error?: string }> {
  try {
    const headers = buildAuthHeaders(authuser);
    const res = await fetchBoundedApi(`/api/drive/shares/${encodeURIComponent(shareId)}`, {
      method: "DELETE",
      credentials: "include",
      headers,
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok) return { ok: true };
    return { ok: false, error: data?.message || data?.error || "Failed to revoke share link." };
  } catch {
    return { ok: false, error: "Network error while revoking share link." };
  }
}

export async function fetchShortShareWithPasscode(
  shareId: string,
  passcode?: string
): Promise<FetchShareDetailedResult> {
  try {
    const cleanId = shareId.trim();
    const res = passcode
      ? await fetchBoundedApi(`/api/drive/shares/${encodeURIComponent(cleanId)}/unlock`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ passcode }),
        })
      : await fetchBoundedApi(`/api/drive/shares/${encodeURIComponent(cleanId)}`, {
          method: "GET",
          headers: { Accept: "application/json" },
        });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok) {
      return { ok: true, ttlRemaining: data.ttlRemaining, data: data.data };
    }
    if (data?.requiresPassword) {
      return {
        ok: false,
        requiresPassword: true,
        meta: {
          fileName: data.fileName,
          mimeType: data.mimeType,
          sizeBytes: data.sizeBytes,
          ownerUsername: data.ownerUsername,
        },
        error: data.message || "Passcode required.",
      };
    }
    return { ok: false, error: data?.message || data?.error || "Share link not found or expired." };
  } catch {
    return { ok: false, error: "Failed to fetch shared file." };
  }
}
