import { useState, useCallback, useRef, useEffect } from "react";
import type { TelegramClient } from "@mtcute/web";
import JSZip from "jszip";
import {
  downloadFile as downloadFileLib,
  downloadFileToMemory,
} from "../lib/downloader";
import { ensureConnected } from "../lib/client";
import { runWithConcurrency } from "../lib/async";
import {
  listOfflinePinnedFileIds,
  loadOfflinePinnedFile,
  removeOfflinePinnedFile,
  saveOfflinePinnedFile,
} from "../lib/db";
import type { DriveConfig, DriveFile, DownloadProgress } from "../types";

export interface UseFileDownloadsOptions {
  onDownloadError?: (message: string) => void;
  onOfflinePinChange?: (pinnedCount: number) => void;
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function useFileDownloads(options?: UseFileDownloadsOptions) {
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [pinnedFileIds, setPinnedFileIds] = useState<Set<number>>(new Set());
  const downloadAbortControllers = useRef<Map<string, AbortController>>(new Map());
  const batchAbortController = useRef<AbortController | null>(null);

  useEffect(() => {
    void listOfflinePinnedFileIds().then((ids) => setPinnedFileIds(ids));
  }, []);

  const downloadFile = useCallback(
    async (client: TelegramClient, config: DriveConfig, file: DriveFile) => {
      downloadAbortControllers.current.forEach((controller) => controller.abort());
      downloadAbortControllers.current.clear();
      const controller = new AbortController();
      const downloadId = `${file.id}-${Date.now()}`;
      downloadAbortControllers.current.set(downloadId, controller);
      const startedAt = performance.now();

      setDownloadProgress({
        name: file.name,
        progress: 0,
        downloadedBytes: 0,
        totalBytes: file.size,
        speedBps: 0,
      });

      try {
        const offlineBlob = await loadOfflinePinnedFile(file.id);
        if (offlineBlob) {
          triggerBlobDownload(offlineBlob, file.name);
          return;
        }
        await ensureConnected();
        await downloadFileLib(
          client,
          config,
          file.manifest,
          (downloaded, total) => {
            const elapsedSeconds = Math.max((performance.now() - startedAt) / 1000, 0.001);
            setDownloadProgress({
              name: file.name,
              progress: total > 0 ? Math.round((downloaded / total) * 100) : 0,
              downloadedBytes: downloaded,
              totalBytes: total,
              speedBps: downloaded / elapsedSeconds,
            });
          },
          controller.signal
        );
      } catch (err) {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          const msg = err instanceof Error ? err.message : `Failed to download "${file.name}".`;
          optionsRef.current?.onDownloadError?.(msg);
        }
        console.error("Download failed:", err);
      } finally {
        downloadAbortControllers.current.delete(downloadId);
        setDownloadProgress(null);
      }
    },
    []
  );

  const downloadFilesBatch = useCallback(
    async (client: TelegramClient, config: DriveConfig, filesToDownload: DriveFile[]) => {
      if (filesToDownload.length === 0) return;
      if (filesToDownload.length === 1) {
        await downloadFile(client, config, filesToDownload[0]);
        return;
      }

      if (batchAbortController.current) {
        batchAbortController.current.abort();
      }
      const masterController = new AbortController();
      batchAbortController.current = masterController;
      const signal = masterController.signal;

      downloadAbortControllers.current.forEach((controller) => controller.abort());
      downloadAbortControllers.current.clear();

      const totalBytes = filesToDownload.reduce((sum, file) => sum + file.size, 0);
      const downloadedById = new Map<number, number>();
      const blobsByName = new Map<string, Blob>();
      const startedAt = performance.now();
      const label = `${filesToDownload.length} files (ZIP)`;

      const emitProgress = () => {
        const downloadedBytes = Array.from(downloadedById.values()).reduce((sum, bytes) => sum + bytes, 0);
        const elapsedSeconds = Math.max((performance.now() - startedAt) / 1000, 0.001);
        setDownloadProgress({
          name: label,
          progress: totalBytes > 0 ? Math.round((downloadedBytes / totalBytes) * 100) : 0,
          downloadedBytes,
          totalBytes,
          speedBps: downloadedBytes / elapsedSeconds,
        });
      };

      setDownloadProgress({
        name: label,
        progress: 0,
        downloadedBytes: 0,
        totalBytes,
        speedBps: 0,
      });

      const usedNames = new Map<string, number>();
      const uniqueZipName = (rawName: string) => {
        const count = usedNames.get(rawName) || 0;
        usedNames.set(rawName, count + 1);
        if (count === 0) return rawName;
        const dot = rawName.lastIndexOf(".");
        return dot > 0 ? `${rawName.slice(0, dot)} (${count})${rawName.slice(dot)}` : `${rawName} (${count})`;
      };

      const tasks = filesToDownload.map((file) => async () => {
        if (signal.aborted) return;
        const downloadId = `${file.id}-${Date.now()}`;
        const controller = new AbortController();
        downloadAbortControllers.current.set(downloadId, controller);
        const onMasterAbort = () => controller.abort();
        signal.addEventListener("abort", onMasterAbort);

        try {
          let blob = await loadOfflinePinnedFile(file.id);
          if (!blob) {
            await ensureConnected();
            blob = await downloadFileToMemory(
              client,
              config,
              file.manifest,
              (downloaded) => {
                downloadedById.set(file.id, downloaded);
                emitProgress();
              },
              controller.signal
            );
          } else {
            downloadedById.set(file.id, file.size);
            emitProgress();
          }
          blobsByName.set(uniqueZipName(file.name), blob);
        } catch (err) {
          console.error(`Download failed for ${file.name}:`, err);
        } finally {
          signal.removeEventListener("abort", onMasterAbort);
          downloadAbortControllers.current.delete(downloadId);
        }
      });

      try {
        await runWithConcurrency(tasks, 3, signal);
        if (signal.aborted || blobsByName.size === 0) {
          if (!signal.aborted && blobsByName.size === 0) {
            optionsRef.current?.onDownloadError?.("Failed to download selected files.");
          }
          return;
        }
        const zip = new JSZip();
        for (const [entryName, blob] of blobsByName) {
          zip.file(entryName, blob);
        }
        const archiveBlob = await zip.generateAsync({ type: "blob" });
        triggerBlobDownload(archiveBlob, `bansify-drive-${Date.now()}.zip`);
      } catch (err) {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          optionsRef.current?.onDownloadError?.("Batch ZIP download failed.");
        }
        console.warn("Batch download aborted or failed:", err);
      } finally {
        setDownloadProgress(null);
        batchAbortController.current = null;
      }
    },
    [downloadFile]
  );

  const toggleOfflinePin = useCallback(
    async (client: TelegramClient, config: DriveConfig, file: DriveFile): Promise<boolean> => {
      if (pinnedFileIds.has(file.id)) {
        await removeOfflinePinnedFile(file.id);
        setPinnedFileIds((prev) => {
          const next = new Set(prev);
          next.delete(file.id);
          optionsRef.current?.onOfflinePinChange?.(next.size);
          return next;
        });
        return false;
      }
      await ensureConnected();
      const blob = await downloadFileToMemory(client, config, file.manifest);
      await saveOfflinePinnedFile(file.id, blob, file.name);
      setPinnedFileIds((prev) => {
        const next = new Set(prev);
        next.add(file.id);
        optionsRef.current?.onOfflinePinChange?.(next.size);
        return next;
      });
      return true;
    },
    [pinnedFileIds]
  );

  const cancelDownload = useCallback(() => {
    if (batchAbortController.current) batchAbortController.current.abort();
    downloadAbortControllers.current.forEach((controller) => controller.abort());
    downloadAbortControllers.current.clear();
    setDownloadProgress(null);
  }, []);

  const resetDownloads = useCallback(() => {
    downloadAbortControllers.current.forEach((c) => c.abort());
    downloadAbortControllers.current.clear();
    batchAbortController.current?.abort();
    batchAbortController.current = null;
    setDownloadProgress(null);
  }, []);

  return {
    downloadProgress,
    pinnedFileIds,
    downloadFile,
    downloadFilesBatch,
    toggleOfflinePin,
    cancelDownload,
    resetDownloads,
  };
}
