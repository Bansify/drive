import { useState, useCallback, useRef, useEffect } from "react";
import type { TelegramClient } from "@mtcute/web";
import { clearCachedDriveConfig } from "../lib/radar";
import { getTopics, createTopic, deleteTopic, renameTopic } from "../lib/topics";
import { ensureConnected } from "../lib/client";
import { isDriveGroupMissingError } from "../lib/driveErrors";
import {
  createDriveRecoveryCoordinator,
  type DriveRecoveryResult,
  type VerifyOrRecoverOptions,
} from "../lib/driveRecovery";
import type { DriveConfig, TopicFolder } from "../types";

export function useDrive() {
  const [driveConfig, setDriveConfigState] = useState<DriveConfig | null>(null);
  const [topics, setTopicsState] = useState<TopicFolder[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string>("");
  const topicsCache = useRef<Map<string, TopicFolder[]>>(new Map());
  const driveConfigRef = useRef<DriveConfig | null>(null);
  const topicsRef = useRef<TopicFolder[]>([]);
  const coordinatorRef = useRef(createDriveRecoveryCoordinator());

  const applyDriveState = useCallback(
    (nextConfig: DriveConfig | null, nextTopics: TopicFolder[], clearPreviousTopicCache = false) => {
      if (clearPreviousTopicCache) {
        topicsCache.current.clear();
      }
      driveConfigRef.current = nextConfig;
      topicsRef.current = nextTopics;
      setDriveConfigState(nextConfig);
      setTopicsState(nextTopics);
      if (nextConfig?.chatId && nextTopics.length > 0) {
        topicsCache.current.set(nextConfig.chatId, nextTopics);
      }
    },
    []
  );

  /**
   * Hydrate cached driveConfig & folder topics immediately (< 30ms) from encrypted D1 vault
   * before or while the MTProto WebSocket handshake runs in the background.
   */
  const hydrateCachedDrive = useCallback(
    (cachedConfig?: DriveConfig | null, cachedTopics?: TopicFolder[] | null) => {
      if (cachedConfig && cachedConfig.chatId) {
        const nextTopics =
          Array.isArray(cachedTopics) && cachedTopics.length > 0
            ? cachedTopics
            : topicsRef.current;
        applyDriveState(cachedConfig, nextTopics);
      }
    },
    [applyDriveState]
  );

  const verifyOrRecoverDrive = useCallback(
    async (
      client: TelegramClient,
      options?: VerifyOrRecoverOptions
    ): Promise<DriveRecoveryResult | null> => {
      const hasConfig = Boolean(driveConfigRef.current);
      if (!hasConfig || options?.failedChatId !== undefined || options?.force) {
        setSyncing((prev) => (hasConfig && !options?.failedChatId ? prev : true));
      }
      try {
        return await coordinatorRef.current.verifyOrRecover(
          client,
          {
            getConfig: () => driveConfigRef.current,
            getTopics: () => topicsRef.current,
            applyState: (nextConfig, nextTopics, recovered) => {
              applyDriveState(nextConfig, nextTopics, recovered);
            },
            setStatus: (status) => setSyncStatus(status),
          },
          options
        );
      } catch (err) {
        console.error("Failed to verify or recover drive:", err);
        setSyncStatus("Failed to set up drive. Please refresh.");
        return null;
      } finally {
        setSyncing(false);
      }
    },
    [applyDriveState]
  );

  const initDrive = useCallback(
    async (client: TelegramClient) => {
      await verifyOrRecoverDrive(client);
    },
    [verifyOrRecoverDrive]
  );

  const refreshTopics = useCallback(
    async (client: TelegramClient) => {
      if (!driveConfigRef.current) return;
      await ensureConnected();
      try {
        const folders = await getTopics(client, driveConfigRef.current);
        applyDriveState(driveConfigRef.current, folders);
      } catch (err) {
        if (isDriveGroupMissingError(err)) {
          await verifyOrRecoverDrive(client, { failedChatId: driveConfigRef.current.chatId });
          return;
        }
        throw err;
      }
    },
    [applyDriveState, verifyOrRecoverDrive]
  );

  const addFolder = useCallback(
    async (client: TelegramClient, name: string) => {
      if (!driveConfigRef.current) return;
      await ensureConnected();
      try {
        const topic = await createTopic(client, driveConfigRef.current, name);
        if (topic) {
          const nextTopics = [...topicsRef.current, topic];
          applyDriveState(driveConfigRef.current, nextTopics);
        }
      } catch (err) {
        if (isDriveGroupMissingError(err)) {
          const recovered = await verifyOrRecoverDrive(client, {
            failedChatId: driveConfigRef.current.chatId,
            requiredTopicTitle: name,
          });
          if (recovered) return;
        }
        throw err;
      }
    },
    [applyDriveState, verifyOrRecoverDrive]
  );

  const removeFolder = useCallback(
    async (client: TelegramClient, topicId: number) => {
      if (!driveConfigRef.current) return;
      await ensureConnected();
      try {
        const ok = await deleteTopic(client, driveConfigRef.current, topicId);
        if (ok) {
          applyDriveState(
            driveConfigRef.current,
            topicsRef.current.filter((t) => t.id !== topicId)
          );
        }
      } catch (err) {
        if (isDriveGroupMissingError(err)) {
          await verifyOrRecoverDrive(client, { failedChatId: driveConfigRef.current.chatId });
        } else {
          throw err;
        }
      }
    },
    [applyDriveState, verifyOrRecoverDrive]
  );

  const renameFolder = useCallback(
    async (client: TelegramClient, topicId: number, title: string) => {
      if (!driveConfigRef.current) return false;
      const nextTitle = title.trim();
      if (!nextTitle) return false;
      await ensureConnected();
      try {
        const ok = await renameTopic(client, driveConfigRef.current, topicId, nextTitle);
        if (ok) {
          const nextTopics = topicsRef.current.map((topic) =>
            topic.id === topicId ? { ...topic, title: nextTitle } : topic
          );
          topicsCache.current.delete(driveConfigRef.current.chatId);
          applyDriveState(driveConfigRef.current, nextTopics);
        }
        return ok;
      } catch (err) {
        if (isDriveGroupMissingError(err)) {
          await verifyOrRecoverDrive(client, { failedChatId: driveConfigRef.current.chatId });
          return false;
        }
        throw err;
      }
    },
    [applyDriveState, verifyOrRecoverDrive]
  );

  const updateFolderCount = useCallback(
    (topicId: number, count: number) => {
      const target = topicsRef.current.find((t) => t.id === topicId);
      if (!target || target.messageCount === count) return;
      const nextTopics = topicsRef.current.map((t) =>
        t.id === topicId ? { ...t, messageCount: Math.max(0, count) } : t
      );
      topicsRef.current = nextTopics;
      setTopicsState(nextTopics);
    },
    []
  );

  const customizeFolder = useCallback(
    (topicId: number, updates: { colorTag?: string; iconName?: string }) => {
      if (!driveConfigRef.current) return;
      const nextTopics = topicsRef.current.map((topic) =>
        topic.id === topicId ? { ...topic, ...updates } : topic
      );
      applyDriveState(driveConfigRef.current, nextTopics);
    },
    [applyDriveState]
  );

  const ensureTrashFolder = useCallback(
    async (client: TelegramClient): Promise<TopicFolder | null> => {
      if (!driveConfigRef.current) return null;
      const existing = topicsRef.current.find(
        (t) => t.isTrash || t.title.trim().toLowerCase() === "trash"
      );
      if (existing) return existing;
      await ensureConnected();
      const created = await createTopic(client, driveConfigRef.current, "Trash");
      if (!created) return null;
      const trashTopic: TopicFolder = {
        ...created,
        isTrash: true,
        iconName: "delete",
        colorTag: "rose",
      };
      applyDriveState(driveConfigRef.current, [...topicsRef.current, trashTopic]);
      return trashTopic;
    },
    [applyDriveState]
  );

  const filterTopics = useCallback(
    (query: string) => {
      if (!query.trim()) return topics;
      const q = query.toLowerCase();
      return topics.filter((t) => t.title.toLowerCase().includes(q));
    },
    [topics]
  );

  const resetDrive = useCallback(() => {
    applyDriveState(null, [], true);
    setSyncing(false);
    setSyncStatus("");
    clearCachedDriveConfig();
  }, [applyDriveState]);

  return {
    driveConfig,
    topics,
    syncing,
    syncStatus,
    hydrateCachedDrive,
    verifyOrRecoverDrive,
    initDrive,
    refreshTopics,
    addFolder,
    removeFolder,
    renameFolder,
    updateFolderCount,
    customizeFolder,
    ensureTrashFolder,
    filterTopics,
    resetDrive,
  };
}

export function useDriveBootVerify({
  connected,
  client,
  driveConfig,
  syncing,
  initDrive,
  verifyOrRecoverDrive,
  onGroupRecovered,
}: {
  connected: boolean;
  client: TelegramClient | null;
  driveConfig: DriveConfig | null;
  syncing: boolean;
  initDrive: (client: TelegramClient) => Promise<void>;
  verifyOrRecoverDrive: (client: TelegramClient) => Promise<DriveRecoveryResult | null>;
  onGroupRecovered?: () => void;
}) {
  const verifiedChatRef = useRef<string | null>(null);
  const onRecoveredRef = useRef(onGroupRecovered);
  useEffect(() => {
    onRecoveredRef.current = onGroupRecovered;
  }, [onGroupRecovered]);

  useEffect(() => {
    if (!connected || !client) {
      verifiedChatRef.current = null;
      return;
    }
    if (syncing) return;
    if (!driveConfig) {
      verifiedChatRef.current = null;
      void initDrive(client);
      return;
    }
    if (verifiedChatRef.current === driveConfig.chatId) return;
    verifiedChatRef.current = driveConfig.chatId;
    void verifyOrRecoverDrive(client).then((res) => {
      if (res?.config.chatId) {
        verifiedChatRef.current = res.config.chatId;
      }
      if (res?.recovered) {
        onRecoveredRef.current?.();
      }
    });
  }, [connected, client, driveConfig, syncing, initDrive, verifyOrRecoverDrive]);
}
