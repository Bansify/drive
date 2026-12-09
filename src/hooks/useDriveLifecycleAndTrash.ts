import { useState, useCallback, useEffect, useRef } from "react";
import type { TelegramClient } from "@mtcute/web";
import type { DriveConfig, DriveFile, TopicFolder } from "../types";
import type { ToastItem } from "../components/ui/ToastStack";

interface UseDriveLifecycleArgs {
  client: TelegramClient | null;
  driveConfig: DriveConfig | null;
  topics: TopicFolder[];
  activeFolderId: number | null;
  previewList: DriveFile[];
  previewFile: DriveFile | null;
  ensureTrashFolder: (client: TelegramClient) => Promise<TopicFolder | null>;
  moveFilesBatch: (client: TelegramClient, config: DriveConfig, files: DriveFile[], targetTopicId: number) => Promise<boolean>;
  deleteFile: (client: TelegramClient, config: DriveConfig, file: DriveFile) => Promise<unknown>;
  deleteFilesBatch: (client: TelegramClient, config: DriveConfig, files: DriveFile[]) => Promise<boolean>;
  hydrateAllCachedTopics: (chatId: string) => Promise<unknown>;
  onPreview: (file: DriveFile) => void | Promise<void>;
}

export function useDriveLifecycleAndTrash({
  client,
  driveConfig,
  topics,
  previewList,
  previewFile,
  ensureTrashFolder,
  moveFilesBatch,
  deleteFile,
  deleteFilesBatch,
  hydrateAllCachedTopics,
  onPreview,
}: UseDriveLifecycleArgs) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const t = timersRef.current.get(id);
    if (t) {
      window.clearTimeout(t);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const triggerToast = useCallback(
    (message: string, type: "success" | "error" | "info" = "info") => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
      const timer = window.setTimeout(() => dismissToast(id), 4500);
      timersRef.current.set(id, timer);
    },
    [dismissToast]
  );

  const [offline, setOffline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [swUpdateReady, setSwUpdateReady] = useState(false);

  useEffect(() => {
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    const onSwUpdate = () => setSwUpdateReady(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("bansify-sw-update", onSwUpdate);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("bansify-sw-update", onSwUpdate);
    };
  }, []);

  const hydratedChatRef = useRef<string | null>(null);
  useEffect(() => {
    if (!driveConfig?.chatId || topics.length === 0) return;
    if (hydratedChatRef.current === driveConfig.chatId) return;
    hydratedChatRef.current = driveConfig.chatId;
    void hydrateAllCachedTopics(driveConfig.chatId);
  }, [driveConfig?.chatId, topics.length, hydrateAllCachedTopics]);

  const isInTrashTopic = useCallback(
    (topicId: number) => {
      const t = topics.find((item) => item.id === topicId);
      return Boolean(t?.isTrash || t?.title.toLowerCase() === "trash");
    },
    [topics]
  );

  const deleteOrTrashFile = useCallback(
    async (file: DriveFile) => {
      if (!client || !driveConfig) return;
      if (isInTrashTopic(file.topicId)) {
        await deleteFile(client, driveConfig, file);
        triggerToast("File permanently deleted.", "success");
        return;
      }
      const trashTopic = await ensureTrashFolder(client);
      const trashId = trashTopic?.id ?? null;
      if (trashId && trashId !== file.topicId) {
        const moved = await moveFilesBatch(client, driveConfig, [file], trashId);
        if (moved) {
          triggerToast("Moved file to Trash.", "success");
          return;
        }
      }
      await deleteFile(client, driveConfig, file);
      triggerToast("File deleted.", "success");
    },
    [client, driveConfig, isInTrashTopic, ensureTrashFolder, moveFilesBatch, deleteFile, triggerToast]
  );

  const deleteOrTrashBatch = useCallback(
    async (batch: DriveFile[]): Promise<boolean> => {
      if (!client || !driveConfig || batch.length === 0) return false;
      const trashTopic = await ensureTrashFolder(client);
      const trashId = trashTopic?.id ?? null;
      const permanent = batch.filter((f) => isInTrashTopic(f.topicId) || !trashId || trashId === f.topicId);
      const toTrash = batch.filter((f) => !isInTrashTopic(f.topicId) && trashId && trashId !== f.topicId);

      let ok = true;
      if (toTrash.length > 0 && trashId) {
        const moved = await moveFilesBatch(client, driveConfig, toTrash, trashId);
        if (!moved) ok = false;
      }
      if (permanent.length > 0) {
        const deleted = await deleteFilesBatch(client, driveConfig, permanent);
        if (!deleted) ok = false;
      }
      return ok;
    },
    [client, driveConfig, ensureTrashFolder, isInTrashTopic, moveFilesBatch, deleteFilesBatch]
  );

  const previewIndex = previewFile ? previewList.findIndex((f) => f.id === previewFile.id) : -1;
  const hasPrev = previewIndex > 0;
  const hasNext = previewIndex !== -1 && previewIndex < previewList.length - 1;
  const handlePrevPreview = useCallback(() => {
    if (hasPrev) void onPreview(previewList[previewIndex - 1]);
  }, [hasPrev, previewIndex, previewList, onPreview]);
  const handleNextPreview = useCallback(() => {
    if (hasNext) void onPreview(previewList[previewIndex + 1]);
  }, [hasNext, previewIndex, previewList, onPreview]);

  return {
    toasts,
    triggerToast,
    dismissToast,
    offline,
    swUpdateReady,
    reloadForUpdate: () => window.location.reload(),
    deleteOrTrashFile,
    deleteOrTrashBatch,
    hasPrev,
    hasNext,
    handlePrevPreview,
    handleNextPreview,
  };
}
