import type { TelegramClient } from "@mtcute/web";
import type { DriveConfig, TopicFolder, UploadProgress } from "../types";
import type { UploadFileOptions } from "./uploader";
import { ensureConnected } from "./client";
import {
  clearCachedDriveConfig,
  checkDriveGroupHealth,
  createDriveGroup,
  ensureDriveForumEnabled,
  scanForDriveGroup,
} from "./radar";
import { createTopic, getTopics } from "./topics";
import {
  DriveGroupMissingError,
  isAbortError,
  isDriveGroupMissingError,
  isTopicMissingError,
} from "./driveErrors";

export const DEFAULT_FOLDER_TITLES = [
  "Videos",
  "Audio",
  "Photos",
  "Documents",
  "Favourite",
] as const;

export interface DriveRecoveryResult {
  config: DriveConfig;
  topics: TopicFolder[];
  recovered: boolean;
}

export interface DriveStateAccessor {
  getConfig: () => DriveConfig | null;
  getTopics: () => TopicFolder[];
  applyState: (config: DriveConfig, topics: TopicFolder[], recovered: boolean) => void;
  setStatus?: (status: string) => void;
}

export interface VerifyOrRecoverOptions {
  force?: boolean;
  failedChatId?: string | number;
  requiredTopicTitle?: string | null;
}

export interface DriveRecoveryDeps {
  ensureConnected: () => Promise<boolean>;
  checkDriveGroupHealth: typeof checkDriveGroupHealth;
  scanForDriveGroup: typeof scanForDriveGroup;
  createDriveGroup: typeof createDriveGroup;
  ensureDriveForumEnabled: typeof ensureDriveForumEnabled;
  getTopics: typeof getTopics;
  createTopic: typeof createTopic;
  clearCachedDriveConfig: typeof clearCachedDriveConfig;
}

const DEFAULT_DEPS: DriveRecoveryDeps = {
  ensureConnected,
  checkDriveGroupHealth,
  scanForDriveGroup,
  createDriveGroup,
  ensureDriveForumEnabled,
  getTopics,
  createTopic,
  clearCachedDriveConfig,
};

function normalizeTopicTitle(title?: string | null): string | null {
  const trimmed = title?.trim();
  if (!trimmed || trimmed.toLowerCase() === "active folder") return null;
  return trimmed;
}

export function resolveTargetTopicId(
  topics: TopicFolder[],
  preferredTitle?: string | null,
  fallbackTopicId = 1
): number {
  const normalized = normalizeTopicTitle(preferredTitle)?.toLowerCase();
  if (normalized) {
    const exact = topics.find((t) => t.title.trim().toLowerCase() === normalized);
    if (exact) return exact.id;
  }
  const general = topics.find((t) => t.id === 1 || t.title.trim().toLowerCase() === "general");
  if (general) return general.id;
  if (topics.length > 0) return topics[0].id;
  return fallbackTopicId;
}

export async function ensureDefaultTopics(
  client: TelegramClient,
  config: DriveConfig,
  deps: Pick<DriveRecoveryDeps, "ensureDriveForumEnabled" | "getTopics" | "createTopic"> = DEFAULT_DEPS,
  setStatus?: (status: string) => void,
  extraFolderTitle?: string | null
): Promise<TopicFolder[]> {
  await deps.ensureDriveForumEnabled(client, config);
  const folders = [...(await deps.getTopics(client, config))];

  if (!folders.some((f) => f.id === 1 || f.title.toLowerCase() === "general")) {
    folders.unshift({
      id: 1,
      title: "General",
      iconColor: 0x6c63ff,
      date: Math.floor(Date.now() / 1000),
      messageCount: 0,
    });
  }

  const desiredTitles: string[] = [...DEFAULT_FOLDER_TITLES];
  const extraTitle = normalizeTopicTitle(extraFolderTitle);
  if (
    extraTitle &&
    extraTitle.toLowerCase() !== "general" &&
    !desiredTitles.some((t) => t.toLowerCase() === extraTitle.toLowerCase())
  ) {
    desiredTitles.push(extraTitle);
  }

  for (let idx = 0; idx < desiredTitles.length; idx++) {
    const title = desiredTitles[idx];
    if (!folders.some((f) => f.title.toLowerCase() === title.toLowerCase())) {
      setStatus?.(`Initializing ${title} folder...`);
      const topic = await deps.createTopic(client, config, title);
      if (topic) {
        folders.push(topic);
      } else if (idx < DEFAULT_FOLDER_TITLES.length) {
        const virtualId = idx + 2;
        if (!folders.some((f) => f.id === virtualId)) {
          folders.push({
            id: virtualId,
            title,
            iconColor: 0x6c63ff,
            date: Math.floor(Date.now() / 1000),
            messageCount: 0,
          });
        }
      }
    }
  }

  return folders;
}

async function ensureTopicExists(
  client: TelegramClient,
  config: DriveConfig,
  topics: TopicFolder[],
  title: string | null,
  deps: Pick<DriveRecoveryDeps, "createTopic">
): Promise<TopicFolder[]> {
  if (!title || title.toLowerCase() === "general") return topics;
  if (topics.some((t) => t.title.toLowerCase() === title.toLowerCase())) return topics;
  try {
    const created = await deps.createTopic(client, config, title);
    if (created) return [...topics, created];
  } catch (err) {
    if (isDriveGroupMissingError(err)) throw err;
  }
  return topics;
}

export function createDriveRecoveryCoordinator(customDeps?: Partial<DriveRecoveryDeps>) {
  const deps: DriveRecoveryDeps = { ...DEFAULT_DEPS, ...customDeps };
  let inFlightPromise: Promise<DriveRecoveryResult | null> | null = null;

  const verifyOrRecover = async (
    client: TelegramClient,
    state: DriveStateAccessor,
    options?: VerifyOrRecoverOptions
  ): Promise<DriveRecoveryResult | null> => {
    const extraTitle = normalizeTopicTitle(options?.requiredTopicTitle);

    const runOnce = async (): Promise<DriveRecoveryResult | null> => {
      await deps.ensureConnected();
      const currentConfig = state.getConfig();
      const currentTopics = state.getTopics();
      const failedChatStr = options?.failedChatId !== undefined ? String(options.failedChatId) : null;

      // Another concurrent caller already replaced the dead chatId with a fresh group.
      if (failedChatStr && currentConfig && String(currentConfig.chatId) !== failedChatStr) {
        const nextTopics = await ensureTopicExists(client, currentConfig, currentTopics, extraTitle, deps);
        if (nextTopics !== currentTopics) {
          state.applyState(currentConfig, nextTopics, false);
        }
        return { config: currentConfig, topics: nextTopics, recovered: true };
      }

      if (currentConfig && !options?.force && !failedChatStr) {
        const health = await deps.checkDriveGroupHealth(client, currentConfig);
        if (health.status === "valid") {
          let nextTopics = currentTopics;
          if (nextTopics.length === 0) {
            nextTopics = await ensureDefaultTopics(client, health.config, deps, state.setStatus, extraTitle);
          } else {
            nextTopics = await ensureTopicExists(client, health.config, currentTopics, extraTitle, deps);
          }
          if (health.config.accessHash !== currentConfig.accessHash || health.config.chatTitle !== currentConfig.chatTitle || nextTopics !== currentTopics) {
            state.applyState(health.config, nextTopics, false);
          }
          return { config: health.config, topics: nextTopics, recovered: false };
        }
        if (health.status === "transient_error") {
          return { config: currentConfig, topics: currentTopics, recovered: false };
        }
      }

      const excludeChatId = options?.failedChatId ?? currentConfig?.chatId;
      state.setStatus?.(
        currentConfig
          ? "Previous Drive group is unavailable. Rebuilding Drive supergroup..."
          : "Scanning your chats for an existing drive..."
      );
      deps.clearCachedDriveConfig();

      let nextConfig = await deps.scanForDriveGroup(client, {
        ...(excludeChatId !== undefined ? { excludeChatId } : {}),
      });
      if (!nextConfig) {
        state.setStatus?.("No drive found. Creating a new supergroup...");
        nextConfig = await deps.createDriveGroup(client);
      }

      state.setStatus?.("Loading folders...");
      const nextTopics = await ensureDefaultTopics(client, nextConfig, deps, state.setStatus, extraTitle);
      const wasExistingGroup = Boolean(currentConfig);
      state.applyState(nextConfig, nextTopics, wasExistingGroup);
      state.setStatus?.("");
      return { config: nextConfig, topics: nextTopics, recovered: wasExistingGroup };
    };

    if (inFlightPromise) {
      const existing = await inFlightPromise;
      if (!existing) return null;
      const latestConfig = state.getConfig() || existing.config;
      if (options?.failedChatId !== undefined && String(latestConfig.chatId) === String(options.failedChatId)) {
        // The earlier flight finished without replacing failedChatId; run targeted recovery now.
      } else {
        const updatedTopics = await ensureTopicExists(client, latestConfig, state.getTopics(), extraTitle, deps);
        if (updatedTopics !== state.getTopics()) {
          state.applyState(latestConfig, updatedTopics, false);
        }
        return { config: latestConfig, topics: updatedTopics, recovered: existing.recovered };
      }
    }

    const active = runOnce().finally(() => {
      if (inFlightPromise === active) {
        inFlightPromise = null;
      }
    });
    inFlightPromise = active;
    return active;
  };

  return { verifyOrRecover };
}

export interface UploadWithRecoveryParams {
  client: TelegramClient;
  config: DriveConfig;
  topicId: number;
  topicTitle?: string | null;
  file: File;
  fileId: string;
  signal?: AbortSignal;
  onProgress: (p: UploadProgress) => void;
  onResetForRecovery?: () => void;
  uploadOptions?: UploadFileOptions;
  uploadFn: (
    client: TelegramClient,
    config: DriveConfig,
    topicId: number,
    file: File,
    onProgress?: (p: UploadProgress) => void,
    fileId?: string,
    signal?: AbortSignal,
    options?: UploadFileOptions
  ) => Promise<void>;
  recoverDrive?: (
    client: TelegramClient,
    failedConfig: DriveConfig,
    topicTitle?: string | null
  ) => Promise<{ config: DriveConfig; topics: TopicFolder[]; recovered: boolean } | null>;
  createTopicFn?: typeof createTopic;
}

export async function executeUploadWithRecovery({
  client,
  config,
  topicId,
  topicTitle,
  file,
  fileId,
  signal,
  onProgress,
  onResetForRecovery,
  uploadOptions,
  uploadFn,
  recoverDrive,
  createTopicFn = createTopic,
}: UploadWithRecoveryParams): Promise<{ config: DriveConfig; topicId: number; recovered: boolean }> {
  try {
    await uploadFn(client, config, topicId, file, onProgress, fileId, signal, uploadOptions);
    return { config, topicId, recovered: false };
  } catch (err) {
    if (signal?.aborted || isAbortError(err)) {
      throw err;
    }

    if (isTopicMissingError(err) && !isDriveGroupMissingError(err)) {
      onResetForRecovery?.();
      const title = normalizeTopicTitle(topicTitle) || "General";
      let fallbackTopicId = 1;
      if (title.toLowerCase() !== "general") {
        const recreated = await createTopicFn(client, config, title).catch(() => null);
        if (recreated) fallbackTopicId = recreated.id;
      }
      if (signal?.aborted) throw new DOMException("Upload cancelled", "AbortError");
      await uploadFn(client, config, fallbackTopicId, file, onProgress, fileId, signal, uploadOptions);
      return { config, topicId: fallbackTopicId, recovered: fallbackTopicId !== topicId };
    }

    if (!isDriveGroupMissingError(err) || !recoverDrive) {
      throw err;
    }

    onResetForRecovery?.();
    const recovered = await recoverDrive(client, config, topicTitle);
    if (!recovered) {
      throw err instanceof DriveGroupMissingError
        ? err
        : new DriveGroupMissingError("CHANNEL_INVALID", config.chatId, err);
    }

    if (signal?.aborted) {
      throw new DOMException("Upload cancelled", "AbortError");
    }

    const nextTopicId = resolveTargetTopicId(recovered.topics, topicTitle, 1);
    await uploadFn(client, recovered.config, nextTopicId, file, onProgress, fileId, signal, uploadOptions);
    return { config: recovered.config, topicId: nextTopicId, recovered: true };
  }
}
