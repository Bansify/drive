import { useState, useCallback, useRef, useEffect } from "react";
import { TelegramClient } from "@mtcute/web";
import {
  listFilesInTopic,
  deleteDriveFile,
  normalizeRenamedFileName,
  renameDriveFile,
} from "../lib/downloader";
import { uploadFile as uploadFileLib, getUploadChunkSize, type UploadFileOptions } from "../lib/uploader";
import { createUploadPauseController, type UploadPauseController } from "../lib/uploadHelpers";
import { ensureConnected } from "../lib/client";
import { isDriveGroupMissingError } from "../lib/driveErrors";
import { executeUploadWithRecovery, resolveTargetTopicId } from "../lib/driveRecovery";
import { parseSearchQuery, matchesSearchFilter } from "../lib/driveOrganizer";
import type { DriveFile, UploadProgress, DriveConfig, TopicFolder } from "../types";
import {
  loadTopicFilesFromDB,
  saveTopicFilesToDB,
  deleteTopicFilesFromDB,
  loadAllCachedTopicsForChat,
} from "../lib/db";
import { useFileTransfer } from "./useFileTransfer";
import { useFileDownloads } from "./useFileDownloads";

export interface UseFilesOptions {
  getTopicTitle?: (topicId: number) => string | undefined;
  onFolderCountChange?: (topicId: number, count: number) => void;
  onDownloadError?: (message: string) => void;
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
  const uploadPauseControllers = useRef<Map<string, UploadPauseController>>(new Map());
  const failedUploadPayloads = useRef<Map<string, { client: TelegramClient; config: DriveConfig; topicId: number; file: File; uploadOptions?: UploadFileOptions }>>(new Map());

  const transfer = useFileTransfer(
    fileCache,
    activeTopicIdRef,
    setFiles,
    (topicId, count) => optionsRef.current?.onFolderCountChange?.(topicId, count)
  );
  const downloads = useFileDownloads({
    onDownloadError: (msg) => optionsRef.current?.onDownloadError?.(msg),
  });
  const [cacheVersion, setCacheVersion] = useState(0);

  const hydrateAllCachedTopics = useCallback(async (chatId: string) => {
    const map = await loadAllCachedTopicsForChat(chatId);
    if (map.size === 0) return 0;
    let totalBytes = 0;
    for (const [topicId, list] of map) {
      if (!fileCache.current.has(topicId)) {
        fileCache.current.set(topicId, list);
      }
      optionsRef.current?.onFolderCountChange?.(topicId, list.length);
      for (const f of list) totalBytes += f.size || 0;
    }
    setCacheVersion((v) => v + 1);
    return totalBytes;
  }, []);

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
            optionsRef.current?.onFolderCountChange?.(topicId, cached.length);
            setFiles(cached);
            setCacheVersion((v) => v + 1);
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
          optionsRef.current?.onFolderCountChange?.(nextTopicId, result.length);
          setFiles(result);
          setCacheVersion((v) => v + 1);
          return;
        }
        fileCache.current.set(topicId, result);
        void saveTopicFilesToDB(topicId, result, config.chatId);
        optionsRef.current?.onFolderCountChange?.(topicId, result.length);
        setFiles(result);
        setCacheVersion((v) => v + 1);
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
      file: File,
      uploadOptions?: UploadFileOptions
    ) => {
      const fileId = `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const controller = new AbortController();
      const pauseCtrl = createUploadPauseController();
      uploadAbortControllers.current.set(fileId, controller);
      uploadPauseControllers.current.set(fileId, pauseCtrl);

      const targetName = uploadOptions?.overrideFileName?.trim() || file.name;
      const totalChunks = Math.max(1, Math.ceil(file.size / getUploadChunkSize(file.size)));
      setUploads((prev) => [
        ...prev,
        {
          fileId,
          fileName: targetName,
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
              uploadOptions: { ...uploadOptions, pauseController: pauseCtrl },
              onProgress: updateProgress,
              onResetForRecovery: () => {
                fileCache.current.clear();
                updateProgress({
                  fileId,
                  fileName: targetName,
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
            failedUploadPayloads.current.delete(fileId);
            if (outcome.recovered) {
              optionsRef.current?.onDriveRecoveredDuringOp?.(outcome.topicId);
            }
            resolve(outcome);
          } catch (err) {
            failedUploadPayloads.current.set(fileId, { client, config: activeConfig, topicId: activeTopicId, file, uploadOptions });
            updateProgress({
              fileId,
              fileName: targetName,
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
            uploadPauseControllers.current.delete(fileId);
            if (didUploadSucceed || controller.signal.aborted) {
              setTimeout(() => {
                setUploads((prev) => prev.filter((u) => u.fileId !== fileId));
              }, 2000);
            }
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

  const pauseUpload = useCallback((fileId: string) => {
    uploadPauseControllers.current.get(fileId)?.pause();
  }, []);

  const resumeUpload = useCallback((fileId: string) => {
    uploadPauseControllers.current.get(fileId)?.resume();
  }, []);

  const dismissUpload = useCallback((fileId: string) => {
    failedUploadPayloads.current.delete(fileId);
    setUploads((prev) => prev.filter((u) => u.fileId !== fileId));
  }, []);

  const retryUpload = useCallback(async (fileId: string) => {
    const saved = failedUploadPayloads.current.get(fileId);
    if (!saved) return;
    failedUploadPayloads.current.delete(fileId);
    setUploads((prev) => prev.filter((u) => u.fileId !== fileId));
    await uploadFile(saved.client, saved.config, saved.topicId, saved.file, saved.uploadOptions);
  }, [uploadFile]);

  const cancelUpload = useCallback((fileId: string) => {
    uploadPauseControllers.current.get(fileId)?.resume();
    uploadPauseControllers.current.delete(fileId);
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
      let ok: boolean;
      try {
        ok = await deleteDriveFile(client, config, file);
      } catch (err) {
        if (isDriveGroupMissingError(err) && optionsRef.current?.onRecoverDeletedDrive) {
          await optionsRef.current.onRecoverDeletedDrive(client, config, optionsRef.current.getTopicTitle?.(file.topicId));
          optionsRef.current.onDriveRecoveredDuringOp?.();
          return false;
        }
        throw err;
      }
      if (!ok) return false;
      fileCache.current.delete(file.topicId);
      const sourceDbFiles = await loadTopicFilesFromDB(file.topicId, config.chatId);
      if (sourceDbFiles) {
        const updatedSource = sourceDbFiles.filter((item) => item.id !== file.id);
        await saveTopicFilesToDB(file.topicId, updatedSource, config.chatId);
        fileCache.current.set(file.topicId, updatedSource);
        optionsRef.current?.onFolderCountChange?.(file.topicId, updatedSource.length);
      } else {
        await deleteTopicFilesFromDB(file.topicId, config.chatId);
      }
      setFiles((prev) => prev.filter((item) => item.id !== file.id));
      setCacheVersion((v) => v + 1);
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
      let ok: boolean;
      try {
        ok = await renameDriveFile(client, config, file, nextName);
      } catch (err) {
        if (isDriveGroupMissingError(err) && optionsRef.current?.onRecoverDeletedDrive) {
          await optionsRef.current.onRecoverDeletedDrive(client, config, optionsRef.current.getTopicTitle?.(file.topicId));
          optionsRef.current.onDriveRecoveredDuringOp?.();
          return false;
        }
        throw err;
      }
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

  const getAllFiles = useCallback(() => {
    if (cacheVersion < 0) return [];
    const all: DriveFile[] = [];
    fileCache.current.forEach((folderFiles) => {
      all.push(...folderFiles);
    });
    return all;
  }, [cacheVersion]);

  const filterFiles = useCallback(
    (query: string, foldersById?: Map<number, TopicFolder>) => {
      const pool = activeTopicIdRef.current === null ? getAllFiles() : files;
      if (!query.trim()) return pool;
      const parsed = parseSearchQuery(query);
      return pool.filter((f) => matchesSearchFilter(f, parsed, foldersById));
    },
    [files, getAllFiles]
  );

  const getRecentFiles = useCallback((limit = 6) => {
    if (cacheVersion < 0) return [];
    const all: DriveFile[] = [];
    fileCache.current.forEach((folderFiles) => {
      all.push(...folderFiles);
    });
    return all.sort((a, b) => b.date - a.date).slice(0, limit);
  }, [cacheVersion]);

  return {
    favouriteFiles: transfer.favouriteFiles,
    loadFavourites: transfer.loadFavourites,
    toggleFavourite: transfer.toggleFavourite,
    files,
    loadingFiles,
    uploads,
    downloadProgress: downloads.downloadProgress,
    pinnedFileIds: downloads.pinnedFileIds,
    toggleOfflinePin: downloads.toggleOfflinePin,
    hydrateAllCachedTopics,
    loadFiles,
    uploadFile,
    pauseUpload,
    resumeUpload,
    retryUpload,
    dismissUpload,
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
