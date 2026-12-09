import { useState, useCallback, useRef, useEffect } from "react";
import { TelegramClient } from "@mtcute/web";
import {
  listFilesInTopic,
  deleteDriveFile,
  normalizeRenamedFileName,
  renameDriveFile,
} from "../lib/downloader";
import { uploadFile as uploadFileLib, getUploadChunkSize } from "../lib/uploader";
import { ensureConnected } from "../lib/client";
import { isDriveGroupMissingError } from "../lib/driveErrors";
import { executeUploadWithRecovery, resolveTargetTopicId } from "../lib/driveRecovery";
import type { DriveFile, UploadProgress, DriveConfig, TopicFolder } from "../types";
import { loadTopicFilesFromDB, saveTopicFilesToDB, deleteTopicFilesFromDB } from "../lib/db";
import { useFileTransfer } from "./useFileTransfer";
import { useFileDownloads } from "./useFileDownloads";

export interface UseFilesOptions {
  getTopicTitle?: (topicId: number) => string | undefined;
  onRecoverDeletedDrive?: (
    client: TelegramClient,
    failedConfig: DriveConfig,
    topicTitle?: string | null
  ) => Promise<{ config: DriveConfig; topics: TopicFolder[]; recovered: boolean } | null>;
  onDriveRecoveredDuringOp?: (nextTopicId?: number) => void;
}

export function useFiles(options?: UseFilesOptions) {
  const optionsRef = useRef<UseFilesOptions | undefined>(options);
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  const [files, setFiles] = useState<DriveFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [uploads, setUploads] = useState<UploadProgress[]>([]);
  const fileCache = useRef<Map<number, DriveFile[]>>(new Map());
  const activeTopicIdRef = useRef<number | null>(null);
  const uploadQueue = useRef<(() => Promise<void>)[]>([]);
  const activeUploadCount = useRef<number>(0);
  const MAX_CONCURRENT_UPLOADS = 3;
  const processQueueRef = useRef<() => void>(() => {});

  const uploadAbortControllers = useRef<Map<string, AbortController>>(new Map());

  const transfer = useFileTransfer(fileCache, activeTopicIdRef, setFiles);
  const downloads = useFileDownloads();

  const loadFiles = useCallback(
    async (
      client: TelegramClient,
      config: DriveConfig,
      topicId: number,
      force = false
    ) => {
      activeTopicIdRef.current = topicId;
      if (!force && fileCache.current.has(topicId)) {
        setFiles(fileCache.current.get(topicId)!);
        return;
      }

      setLoadingFiles(true);
      try {
        if (!force) {
          const cached = await loadTopicFilesFromDB(topicId, config.chatId);
          if (cached && cached.length > 0) {
            fileCache.current.set(topicId, cached);
            setFiles(cached);
            setLoadingFiles(false);
            return;
          }
        }
        await ensureConnected();
        const existing = force ? null : fileCache.current.get(topicId);
        let result: DriveFile[];
        try {
          result = await listFilesInTopic(client, config, topicId, existing);
        } catch (err) {
          const recover = optionsRef.current?.onRecoverDeletedDrive;
          if (!isDriveGroupMissingError(err) || !recover) throw err;
          void deleteTopicFilesFromDB(topicId, config.chatId);
          fileCache.current.clear();
          const topicTitle = optionsRef.current?.getTopicTitle?.(topicId);
          const recovered = await recover(client, config, topicTitle);
          if (!recovered) throw err;
          const nextTopicId = resolveTargetTopicId(recovered.topics, topicTitle, topicId);
          optionsRef.current?.onDriveRecoveredDuringOp?.(nextTopicId);
          result = await listFilesInTopic(client, recovered.config, nextTopicId, null);
          fileCache.current.set(nextTopicId, result);
          void saveTopicFilesToDB(nextTopicId, result, recovered.config.chatId);
          setFiles(result);
          return;
        }
        fileCache.current.set(topicId, result);
        void saveTopicFilesToDB(topicId, result, config.chatId);
        setFiles(result);
      } finally {
        setLoadingFiles(false);
      }
    },
    []
  );

  useEffect(() => {
    processQueueRef.current = () => {
      if (activeUploadCount.current >= MAX_CONCURRENT_UPLOADS || uploadQueue.current.length === 0) {
        return;
      }

      activeUploadCount.current++;
      const nextTask = uploadQueue.current.shift()!;
      void nextTask().finally(() => {
        activeUploadCount.current--;
        processQueueRef.current();
      });

      if (activeUploadCount.current < MAX_CONCURRENT_UPLOADS && uploadQueue.current.length > 0) {
        processQueueRef.current();
      }
    };
  }, []);

  const uploadFile = useCallback(
    async (
      client: TelegramClient,
      config: DriveConfig,
      topicId: number,
      file: File
    ) => {
      const fileId = `${file.name}-${Date.now()}`;
      const controller = new AbortController();
      uploadAbortControllers.current.set(fileId, controller);

      const totalChunks = Math.ceil(file.size / getUploadChunkSize(file.size));
      setUploads((prev) => [
        ...prev,
        {
          fileId,
          fileName: file.name,
          totalChunks,
          uploadedChunks: 0,
          totalBytes: file.size,
          uploadedBytes: 0,
          speedBps: 0,
          status: "preparing",
        },
      ]);

      const updateProgress = (progress: UploadProgress) => {
        setUploads((prev) => {
          const idx = prev.findIndex((u) => u.fileId === progress.fileId);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = progress;
            return copy;
          }
          return [...prev, progress];
        });
      };

      return new Promise<{ config: DriveConfig; topicId: number; recovered: boolean }>((resolve, reject) => {
        const task = async () => {
          let activeConfig = config;
          let activeTopicId = topicId;
          let didUploadSucceed = false;
          try {
            await ensureConnected();
            const topicTitle = optionsRef.current?.getTopicTitle?.(topicId);
            const outcome = await executeUploadWithRecovery({
              client,
              config,
              topicId,
              topicTitle,
              file,
              fileId,
              signal: controller.signal,
              onProgress: updateProgress,
              onResetForRecovery: () => {
                fileCache.current.clear();
                updateProgress({
                  fileId,
                  fileName: file.name,
                  totalChunks,
                  uploadedChunks: 0,
                  totalBytes: file.size,
                  uploadedBytes: 0,
                  speedBps: 0,
                  status: "preparing",
                });
              },
              uploadFn: uploadFileLib,
              recoverDrive: optionsRef.current?.onRecoverDeletedDrive,
            });
            activeConfig = outcome.config;
            activeTopicId = outcome.topicId;
            didUploadSucceed = true;
            if (outcome.recovered) {
              optionsRef.current?.onDriveRecoveredDuringOp?.(outcome.topicId);
            }
            resolve(outcome);
          } catch (err) {
            updateProgress({
              fileId,
              fileName: file.name,
              totalChunks,
              uploadedChunks: 0,
              totalBytes: file.size,
              uploadedBytes: 0,
              speedBps: 0,
              status: "error",
              error: err instanceof Error ? err.message : "Upload failed",
            });
            reject(err);
          } finally {
            uploadAbortControllers.current.delete(fileId);
            setTimeout(() => {
              setUploads((prev) => prev.filter((u) => u.status === "uploading" || u.status === "preparing"));
            }, 2000);

            if (!controller.signal.aborted && didUploadSucceed) {
              fileCache.current.delete(activeTopicId);
              await loadFiles(client, activeConfig, activeTopicId, true).catch(() => {});
            }
          }
        };

        uploadQueue.current.push(task);
        processQueueRef.current();
      });
    },
    [loadFiles]
  );

  const cancelUpload = useCallback((fileId: string) => {
    const controller = uploadAbortControllers.current.get(fileId);
    if (controller) {
      controller.abort();
      uploadAbortControllers.current.delete(fileId);
      setUploads((prev) =>
        prev.map((u) =>
          u.fileId === fileId
            ? { ...u, status: "error" as const, error: "Upload cancelled" }
            : u
        )
      );
      setTimeout(() => {
        setUploads((prev) => prev.filter((u) => u.fileId !== fileId));
      }, 2000);
    }
  }, []);

  const deleteFile = useCallback(
    async (client: TelegramClient, config: DriveConfig, file: DriveFile) => {
      await ensureConnected();
      const ok = await deleteDriveFile(client, config, file);
      if (!ok) return false;
      fileCache.current.delete(file.topicId);
      const sourceDbFiles = await loadTopicFilesFromDB(file.topicId, config.chatId);
      if (sourceDbFiles) {
        const updatedSource = sourceDbFiles.filter((item) => item.id !== file.id);
        await saveTopicFilesToDB(file.topicId, updatedSource, config.chatId);
        fileCache.current.set(file.topicId, updatedSource);
      } else {
        await deleteTopicFilesFromDB(file.topicId, config.chatId);
      }
      setFiles((prev) => prev.filter((item) => item.id !== file.id));
      return true;
    },
    []
  );

  const renameFile = useCallback(
    async (
      client: TelegramClient,
      config: DriveConfig,
      file: DriveFile,
      name: string
    ) => {
      const nextName = normalizeRenamedFileName(file, name);
      if (!nextName) return false;
      await ensureConnected();
      const ok = await renameDriveFile(client, config, file, nextName);
      if (!ok) return false;
      const renamed = {
        ...file,
        name: nextName,
        manifest: { ...file.manifest, fileName: nextName },
      };
      setFiles((prev) =>
        prev.map((item) => (item.id === file.id ? renamed : item))
      );
      const cached = fileCache.current.get(file.topicId);
      if (cached) {
        fileCache.current.set(
          file.topicId,
          cached.map((item) => (item.id === file.id ? renamed : item))
        );
      }
      const sourceDbFiles = await loadTopicFilesFromDB(file.topicId, config.chatId);
      if (sourceDbFiles) {
        const updatedSource = sourceDbFiles.map((item) => (item.id === file.id ? renamed : item));
        await saveTopicFilesToDB(file.topicId, updatedSource, config.chatId);
      }
      return true;
    },
    []
  );

  const { resetDownloads } = downloads;
  const resetFiles = useCallback(() => {
    uploadAbortControllers.current.forEach((c) => c.abort());
    uploadAbortControllers.current.clear();
    resetDownloads();
    uploadQueue.current = [];
    fileCache.current.clear();
    activeTopicIdRef.current = null;
    setFiles([]);
    setLoadingFiles(false);
    setUploads([]);
    transfer.resetTransferState();
  }, [transfer, resetDownloads]);

  const clearFinishedUploads = useCallback(() => {
    setUploads((prev) => prev.filter((u) => u.status !== "done"));
  }, []);

  const filterFiles = useCallback(
    (query: string) => {
      if (!query.trim()) return files;
      const q = query.toLowerCase();
      return files.filter((f) => f.name.toLowerCase().includes(q));
    },
    [files]
  );

  const getRecentFiles = useCallback((limit = 6) => {
    const all: DriveFile[] = [];
    fileCache.current.forEach((folderFiles) => {
      all.push(...folderFiles);
    });
    return all.sort((a, b) => b.date - a.date).slice(0, limit);
  }, []);

  const getAllFiles = useCallback(() => {
    const all: DriveFile[] = [];
    fileCache.current.forEach((folderFiles) => {
      all.push(...folderFiles);
    });
    return all;
  }, []);

  return {
    favouriteFiles: transfer.favouriteFiles,
    loadFavourites: transfer.loadFavourites,
    toggleFavourite: transfer.toggleFavourite,
    files,
    loadingFiles,
    uploads,
    downloadProgress: downloads.downloadProgress,
    loadFiles,
    uploadFile,
    downloadFile: downloads.downloadFile,
    downloadFilesBatch: downloads.downloadFilesBatch,
    cancelUpload,
    cancelDownload: downloads.cancelDownload,
    deleteFile,
    renameFile,
    clearFinishedUploads,
    filterFiles,
    indexing: transfer.indexing,
    indexingProgress: transfer.indexingProgress,
    indexAllFolders: transfer.indexAllFolders,
    getRecentFiles,
    getAllFiles,
    deleteFilesBatch: transfer.deleteFilesBatch,
    moveFile: transfer.moveFile,
    copyFile: transfer.copyFile,
    moveFilesBatch: transfer.moveFilesBatch,
    copyFilesBatch: transfer.copyFilesBatch,
    resetFiles,
  };
}
