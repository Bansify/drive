import { useEffect, useState } from "react";
import JSZip from "jszip";
import { formatBytes } from "../../lib/manifest";

interface ArchiveEntry {
  name: string;
  dir: boolean;
  size: number;
  extract: () => Promise<Blob>;
}

export function PreviewArchiveView({ url, fileName }: { url: string; fileName: string }) {
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [errorState, setErrorState] = useState<{ url: string; message: string } | null>(null);
  const [entries, setEntries] = useState<ArchiveEntry[]>([]);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then((res) => res.arrayBuffer())
      .then((buf) => JSZip.loadAsync(buf))
      .then((zip) => {
        if (cancelled) return;
        const list: ArchiveEntry[] = [];
        zip.forEach((relPath, entry) => {
          list.push({
            name: relPath,
            dir: entry.dir,
            size: (entry as any)._data?.uncompressedSize ?? 0,
            extract: () => entry.async("blob"),
          });
        });
        list.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
        setEntries(list);
        setErrorState(null);
        setLoadedUrl(url);
      })
      .catch(() => {
        if (!cancelled) {
          setErrorState({ url, message: "Could not read archive entries." });
          setLoadedUrl(url);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  const loading = loadedUrl !== url;
  const error = errorState?.url === url ? errorState.message : null;

  const handleExtract = async (entry: ArchiveEntry) => {
    const blob = await entry.extract();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objUrl;
    a.download = entry.name.split("/").pop() || "extracted-file";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(objUrl), 30_000);
  };

  const visible = entries.filter((e) => !filter.trim() || e.name.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="w-full h-full max-w-4xl mx-auto p-3 sm:p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#141414] border border-white/10">
        <span className="text-xs font-semibold text-white/85 truncate">{fileName} ({entries.length} entries)</span>
        <input
          type="text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter archive..."
          className="px-3 py-1 rounded-lg bg-white/5 border border-white/10 text-xs text-white focus:outline-none"
        />
      </div>
      <div className="flex-1 overflow-auto rounded-xl bg-[#0d1117] border border-white/10 divide-y divide-white/5">
        {loading ? (
          <p className="p-8 text-center text-xs text-white/50">Reading ZIP archive...</p>
        ) : error ? (
          <p className="p-8 text-center text-xs text-red-400">{error}</p>
        ) : visible.length === 0 ? (
          <p className="p-8 text-center text-xs text-white/50">No matching archive entries.</p>
        ) : (
          visible.map((entry) => (
            <div key={entry.name} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-white/80 hover:bg-white/[0.03]">
              <span className="truncate font-mono">{entry.dir ? `📁 ${entry.name}` : entry.name}</span>
              {!entry.dir && (
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-[11px] font-mono text-white/40">{entry.size > 0 ? formatBytes(entry.size) : ""}</span>
                  <button
                    type="button"
                    onClick={() => void handleExtract(entry)}
                    className="px-2.5 py-1 rounded-lg bg-[var(--bansify-primary-container)] text-[var(--bansify-on-primary-container)] text-[11px] font-semibold cursor-pointer"
                  >
                    Extract
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
