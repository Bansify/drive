import { useState, useCallback, useRef } from "react";
import type { TelegramClient } from "@mtcute/web";
import { downloadFile as downloadFileLib } from "../lib/downloader";
import { ensureConnected } from "../lib/client";
import type { DriveConfig, DriveFile, DownloadProgress } from "../types";

async function runWithConcurrency<T>(
  tasks: (() => Promise<T>)[],
  concurrency: number
): Promise<T[]> {
  const results: T[] = [];
  let index = 0;
  async function worker() {
    while (index < tasks.length) {
      const current = index++;
      results[current] = await tasks[current]();
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, tasks.length) }).map(() => worker())
  );
  return results;
}

export function useFileDownloads() {
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const downloadAbortControllers = useRef<Map<string, AbortController>>(new Map());
  const batchAbortController = useRef<AbortController | null>(null);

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
      const startedAt = performance.now();
      const label = `${filesToDownload.length} files`;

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

      const tasks = filesToDownload.map((file) => async () => {
        if (signal.aborted) return;
        const downloadId = `${file.id}-${Date.now()}`;
        const controller = new AbortController();
        downloadAbortControllers.current.set(downloadId, controller);
        const onMasterAbort = () => controller.abort();
        signal.addEventListener("abort", onMasterAbort);

        try {
          await ensureConnected();
          await downloadFileLib(
            client,
            config,
            file.manifest,
            (downloaded) => {
              downloadedById.set(file.id, downloaded);
              emitProgress();
            },
            controller.signal
          );
        } catch (err) {
          console.error(`Download failed for ${file.name}:`, err);
        } finally {
          signal.removeEventListener("abort", onMasterAbort);
          downloadAbortControllers.current.delete(downloadId);
        }
      });

      let abortHandler: (() => void) | null = null;
      const abortPromise = new Promise<never>((_, reject) => {
        abortHandler = () => reject(new DOMException("Download aborted", "AbortError"));
        signal.addEventListener("abort", abortHandler);
      });

      try {
        const batchPromise = runWithConcurrency(tasks, 3);
        await Promise.race([batchPromise, abortPromise]);
      } catch (err) {
        console.warn("Batch download aborted:", err);
      } finally {
        if (abortHandler) signal.removeEventListener("abort", abortHandler);
        setDownloadProgress(null);
        batchAbortController.current = null;
      }
    },
    []
  );

  const cancelDownload = useCallback(() => {
    if (batchAbortController.current) {
      batchAbortController.current.abort();
    }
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
    downloadFile,
    downloadFilesBatch,
    cancelDownload,
    resetDownloads,
  };
}
