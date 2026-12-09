import type { DriveFile } from "../types";

export function getFileCategory(fileName: string): string {
  const ext = fileName.split(".").pop()?.toLowerCase() || "";
  if (["png", "jpg", "jpeg", "gif", "webp", "svg", "heic", "avif"].includes(ext)) return "image";
  if (["mp4", "webm", "ogg", "mov", "mkv", "m4v"].includes(ext)) return "video";
  if (["mp3", "wav", "m4a", "flac", "opus", "aac"].includes(ext)) return "audio";
  if (["pdf", "docx", "xlsx", "xls", "csv", "txt", "md", "json", "zip", "rar", "7z", "tar", "epub"].includes(ext)) {
    return "document";
  }
  return "other";
}

export function filterAndSortDashboardFiles(
  baseFiles: DriveFile[],
  selectedCategory: string,
  favouriteChunks: Set<string>,
  sortBy: "name" | "size" | "date",
  sortOrder: "asc" | "desc"
): DriveFile[] {
  let filtered = baseFiles;
  if (selectedCategory === "docs") {
    filtered = filtered.filter((f) => getFileCategory(f.name) === "document");
  } else if (selectedCategory === "media") {
    filtered = filtered.filter((f) => ["image", "video", "audio"].includes(getFileCategory(f.name)));
  } else if (selectedCategory === "starred") {
    filtered = filtered.filter((f) => favouriteChunks.has(f.manifest.chunks.join(",")));
  } else if (selectedCategory !== "all" && selectedCategory !== "folders") {
    filtered = filtered.filter((f) => getFileCategory(f.name) === selectedCategory);
  }

  return [...filtered].sort((a, b) => {
    let comp = 0;
    if (sortBy === "name") comp = a.name.localeCompare(b.name);
    else if (sortBy === "size") comp = a.size - b.size;
    else if (sortBy === "date") comp = a.date - b.date;
    return sortOrder === "asc" ? comp : -comp;
  });
}
