import type { DriveFile, TopicFolder } from "../types";
import { isChunkOrThumbFileName, parseManifest } from "./manifest";

export interface ParsedSearchQuery {
  text: string;
  types: string[];
  tags: string[];
  folder?: string;
  minBytes?: number;
  maxBytes?: number;
  afterTimestamp?: number;
}

function parseSizeExpr(raw: string): number | undefined {
  const match = raw.trim().toLowerCase().match(/^(\d+(?:\.\d+)?)(b|kb|mb|gb)?$/);
  if (!match) return undefined;
  const val = Number(match[1]);
  const unit = match[2] || "b";
  const mult = unit === "gb" ? 1024 ** 3 : unit === "mb" ? 1024 ** 2 : unit === "kb" ? 1024 : 1;
  return Math.floor(val * mult);
}

export function parseSearchQuery(rawQuery: string): ParsedSearchQuery {
  const tokens = rawQuery.trim().split(/\s+/).filter(Boolean);
  const freeTerms: string[] = [];
  const types: string[] = [];
  const tags: string[] = [];
  let folder: string | undefined;
  let minBytes: number | undefined;
  let maxBytes: number | undefined;
  let afterTimestamp: number | undefined;

  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (lower.startsWith("type:")) {
      const val = lower.slice(5);
      if (val) types.push(val);
    } else if (lower.startsWith("tag:")) {
      const val = lower.slice(4);
      if (val) tags.push(val);
    } else if (lower.startsWith("folder:")) {
      folder = lower.slice(7);
    } else if (lower.startsWith("size:>")) {
      minBytes = parseSizeExpr(lower.slice(6));
    } else if (lower.startsWith("size:<")) {
      maxBytes = parseSizeExpr(lower.slice(6));
    } else if (lower.startsWith("date:")) {
      const m = lower.slice(5).match(/^(\d+)(d|h)$/);
      if (m) {
        const secs = Number(m[1]) * (m[2] === "d" ? 86400 : 3600);
        afterTimestamp = Math.floor(Date.now() / 1000) - secs;
      }
    } else {
      freeTerms.push(lower);
    }
  }

  return {
    text: freeTerms.join(" "),
    types,
    tags,
    folder,
    minBytes,
    maxBytes,
    afterTimestamp,
  };
}

export function matchesSearchFilter(
  file: DriveFile,
  parsed: ParsedSearchQuery,
  foldersById?: Map<number, TopicFolder>
): boolean {
  if (parsed.text && !file.name.toLowerCase().includes(parsed.text)) return false;
  if (parsed.types.length > 0) {
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const mime = (file.mimeType || "").toLowerCase();
    const ok = parsed.types.some(
      (t) => ext === t || mime.includes(t) || (t === "docs" && ["pdf", "doc", "docx", "txt", "md"].includes(ext))
    );
    if (!ok) return false;
  }
  if (parsed.tags.length > 0) {
    const fileTags = (file.manifest.tags || []).map((t) => t.toLowerCase());
    if (!parsed.tags.every((t) => fileTags.includes(t))) return false;
  }
  if (parsed.folder && foldersById) {
    const folderTitle = foldersById.get(file.topicId)?.title.toLowerCase() || "";
    if (!folderTitle.includes(parsed.folder)) return false;
  }
  if (parsed.minBytes !== undefined && file.size < parsed.minBytes) return false;
  if (parsed.maxBytes !== undefined && file.size > parsed.maxBytes) return false;
  if (parsed.afterTimestamp !== undefined && file.date < parsed.afterTimestamp) return false;
  return true;
}

export interface DuplicateGroup {
  key: string;
  size: number;
  name: string;
  files: DriveFile[];
  reclaimableBytes: number;
}

export function findDuplicateFiles(allFiles: DriveFile[]): DuplicateGroup[] {
  const byKey = new Map<string, DriveFile[]>();
  for (const file of allFiles) {
    const key = file.manifest.sha256
      ? `sha:${file.manifest.sha256}`
      : `ns:${file.name.trim().toLowerCase()}:${file.size}`;
    const list = byKey.get(key) || [];
    list.push(file);
    byKey.set(key, list);
  }
  const duplicates: DuplicateGroup[] = [];
  for (const [key, list] of byKey) {
    if (list.length > 1) {
      const sorted = [...list].sort((a, b) => b.date - a.date);
      duplicates.push({
        key,
        size: sorted[0].size,
        name: sorted[0].name,
        files: sorted,
        reclaimableBytes: sorted[0].size * (sorted.length - 1),
      });
    }
  }
  return duplicates.sort((a, b) => b.reclaimableBytes - a.reclaimableBytes);
}

export interface StorageCategoryStats {
  category: "videos" | "photos" | "audio" | "documents" | "archives" | "other";
  label: string;
  bytes: number;
  count: number;
}

export function computeStorageBreakdown(allFiles: DriveFile[]): {
  totalBytes: number;
  categories: StorageCategoryStats[];
  largestFiles: DriveFile[];
} {
  const stats: Record<StorageCategoryStats["category"], StorageCategoryStats> = {
    videos: { category: "videos", label: "Videos", bytes: 0, count: 0 },
    photos: { category: "photos", label: "Photos", bytes: 0, count: 0 },
    audio: { category: "audio", label: "Audio", bytes: 0, count: 0 },
    documents: { category: "documents", label: "Documents", bytes: 0, count: 0 },
    archives: { category: "archives", label: "Archives", bytes: 0, count: 0 },
    other: { category: "other", label: "Other", bytes: 0, count: 0 },
  };

  let totalBytes = 0;
  for (const file of allFiles) {
    totalBytes += file.size || 0;
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const mime = (file.mimeType || "").toLowerCase();
    let cat: StorageCategoryStats["category"] = "other";
    if (mime.startsWith("video/") || ["mp4", "mkv", "mov", "webm", "avi", "3gp", "flv"].includes(ext)) cat = "videos";
    else if (mime.startsWith("image/") || ["jpg", "jpeg", "png", "gif", "webp", "svg", "heic"].includes(ext)) cat = "photos";
    else if (mime.startsWith("audio/") || ["mp3", "wav", "flac", "ogg", "m4a", "aac", "dsf", "dff", "opus"].includes(ext)) cat = "audio";
    else if (["pdf", "doc", "docx", "xls", "xlsx", "csv", "txt", "md", "epub", "json"].includes(ext)) cat = "documents";
    else if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) cat = "archives";
    stats[cat].bytes += file.size || 0;
    stats[cat].count += 1;
  }

  return {
    totalBytes,
    categories: Object.values(stats).sort((a, b) => b.bytes - a.bytes),
    largestFiles: [...allFiles].sort((a, b) => (b.size || 0) - (a.size || 0)).slice(0, 10),
  };
}

export function findOrphanedChunkMessageIds(messages: Array<{ id: number; text?: string; fileName?: string }>): number[] {
  const referencedIds = new Set<number>();
  for (const m of messages) {
    if (!m.text) continue;
    const manifest = parseManifest(m.text);
    if (!manifest) continue;
    for (const cid of manifest.chunks) referencedIds.add(cid);
    if (typeof manifest.thumb === "number") referencedIds.add(manifest.thumb);
  }
  const orphans: number[] = [];
  for (const m of messages) {
    if (referencedIds.has(m.id)) continue;
    if (isChunkOrThumbFileName(m.fileName)) orphans.push(m.id);
  }
  return orphans;
}
