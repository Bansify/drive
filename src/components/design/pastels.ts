/** Pastel palette + file-type mappings for the design system (non-component module). */

export type PastelKey = "purple" | "peach" | "blue" | "mint" | "rose" | "cyan" | "primary";

export const PASTELS: Record<Exclude<PastelKey, "primary">, { bg: string; fg: string }> = {
  purple: { bg: "var(--bansify-card-purple)", fg: "var(--bansify-on-card-purple)" },
  peach: { bg: "var(--bansify-card-peach)", fg: "var(--bansify-on-card-peach)" },
  blue: { bg: "var(--bansify-card-blue)", fg: "var(--bansify-on-card-blue)" },
  mint: { bg: "var(--bansify-card-mint)", fg: "var(--bansify-on-card-mint)" },
  rose: { bg: "var(--bansify-card-rose)", fg: "var(--bansify-on-card-rose)" },
  cyan: { bg: "var(--bansify-card-cyan)", fg: "var(--bansify-on-card-cyan)" },
};

export const PASTEL_ORDER: Exclude<PastelKey, "primary">[] = ["purple", "peach", "blue", "mint", "rose", "cyan"];

export const SCALLOP_PATH =
  "M50,4 C57,4 60,11 67,13 C74,15 80,10 85,17 C90,24 86,31 89,38 C92,45 97,47 96,54 C95,61 88,63 85,70 C82,77 86,83 80,88 C74,93 67,89 60,92 C53,95 51,98 44,96 C37,94 36,88 29,86 C22,84 16,88 11,82 C6,76 10,69 7,62 C4,55 2,52 4,45 C6,38 12,37 14,30 C16,23 11,17 18,12 C25,7 32,11 39,8 C46,5 43,4 50,4 Z";

export const SCALLOP_PATH_WATERMARK =
  "M50,2 C57,2 60,9 67,11 C74,13 80,8 85,15 C90,22 86,29 89,36 C92,43 99,45 98,53 C97,61 90,63 87,70 C84,77 88,84 82,89 C76,94 69,90 62,93 C55,96 53,100 45,98 C37,96 36,89 29,87 C22,85 16,89 11,83 C6,77 10,70 7,63 C4,56 0,53 2,45 C4,37 11,36 13,29 C15,22 10,16 17,11 C24,6 31,10 38,7 C45,4 43,2 50,2 Z";

/** Pick an icon + pastel for a file name category (design: pastel circular file icons). */
export function fileTypeVisual(name: string): { icon: string; pastel: PastelKey } {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf") return { icon: "picture_as_pdf", pastel: "rose" };
  if (["doc", "docx", "odt", "rtf"].includes(ext)) return { icon: "description", pastel: "blue" };
  if (["xls", "xlsx", "csv", "ods"].includes(ext)) return { icon: "table", pastel: "mint" };
  if (["ppt", "pptx", "key"].includes(ext)) return { icon: "slideshow", pastel: "peach" };
  if (["png", "jpg", "jpeg", "gif", "webp", "svg", "heic"].includes(ext)) return { icon: "image", pastel: "mint" };
  if (["mp4", "webm", "mov", "mkv", "avi"].includes(ext)) return { icon: "movie", pastel: "purple" };
  if (["mp3", "wav", "m4a", "flac", "ogg", "aac"].includes(ext)) return { icon: "music_note", pastel: "peach" };
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return { icon: "folder_zip", pastel: "peach" };
  if (ext === "epub") return { icon: "menu_book", pastel: "purple" };
  if (["txt", "md", "json", "log"].includes(ext)) return { icon: "article", pastel: "cyan" };
  return { icon: "description", pastel: "blue" };
}

/** Pick a scallop color for a folder card (design cycles pastel badges). */
export function folderPastel(index: number): Exclude<PastelKey, "primary"> {
  return PASTEL_ORDER[index % PASTEL_ORDER.length];
}
