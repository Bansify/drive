export interface DroppedFileEntry {
  file: File;
  subPath?: string;
}

async function readEntryFiles(entry: any, prefix = ""): Promise<DroppedFileEntry[]> {
  if (!entry) return [];
  if (entry.isFile) {
    return new Promise((resolve) => {
      entry.file(
        (file: File) => resolve([{ file, ...(prefix ? { subPath: prefix } : {}) }]),
        () => resolve([])
      );
    });
  }
  if (entry.isDirectory) {
    const dirReader = entry.createReader();
    const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
    const allEntries: any[] = [];
    const readBatch = (): Promise<any[]> =>
      new Promise((resolve) => {
        dirReader.readEntries(
          (batch: any[]) => resolve(batch || []),
          () => resolve([])
        );
      });
    for (;;) {
      const batch = await readBatch();
      if (batch.length === 0) break;
      allEntries.push(...batch);
    }
    const nested = await Promise.all(allEntries.map((child) => readEntryFiles(child, nextPrefix)));
    return nested.flat();
  }
  return [];
}

export async function extractDroppedFileEntries(dataTransfer: DataTransfer | null): Promise<DroppedFileEntry[]> {
  if (!dataTransfer) return [];
  const items = Array.from(dataTransfer.items || []);
  const entries = items
    .map((item) => (typeof (item as any).webkitGetAsEntry === "function" ? (item as any).webkitGetAsEntry() : null))
    .filter(Boolean);

  if (entries.length > 0 && entries.some((e) => e.isDirectory)) {
    const grouped = await Promise.all(entries.map((entry) => readEntryFiles(entry)));
    return grouped.flat();
  }

  return Array.from(dataTransfer.files || []).map((file) => {
    const rel = (file as any).webkitRelativePath as string | undefined;
    const parts = rel ? rel.split("/").slice(0, -1).filter(Boolean) : [];
    return {
      file,
      ...(parts.length > 0 ? { subPath: parts.join("/") } : {}),
    };
  });
}
