import { useCallback, useRef, useState } from "react";
import type { TelegramClient } from "@mtcute/web";
import type { DriveConfig, DriveFile, TopicFolder } from "../types";
import type { UploadFileOptions } from "../lib/uploader";
import type { ConflictResolution } from "../components/drive/DuplicateConflictModal";
import { resolveUploadTargetFolder } from "./useShellUpload";
import { getActiveEncryptionPassphrase } from "../lib/cryptoChunks";

export interface UploadEntryInput {
  file: File;
  subPath?: string;
}

interface PendingConflict {
  file: File;
  existingFile: DriveFile;
  remainingCount: number;
  resolve: (choice: { action: ConflictResolution; applyToAll: boolean }) => void;
}

interface UseUploadQueueArgs {
  client: TelegramClient | null;
  driveConfig: DriveConfig | null;
  topics: TopicFolder[];
  activeFolderId: number | null;
  allFiles: DriveFile[];
  uploadFile: (
    client: TelegramClient,
    config: DriveConfig,
    topicId: number,
    file: File,
    options?: UploadFileOptions
  ) => Promise<{ config: DriveConfig; topicId: number; recovered: boolean }>;
  deleteFile: (client: TelegramClient, config: DriveConfig, file: DriveFile) => Promise<unknown>;
  triggerToast: (msg: string, type?: "success" | "error" | "info") => void;
}

function buildRenamedCopyName(fileName: string, existingNames: Set<string>): string {
  const dot = fileName.lastIndexOf(".");
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  const ext = dot > 0 ? fileName.slice(dot) : "";
  let idx = 2;
  let candidate = `${stem} (${idx})${ext}`;
  while (existingNames.has(candidate.toLowerCase())) {
    idx += 1;
    candidate = `${stem} (${idx})${ext}`;
  }
  return candidate;
}

export function useUploadQueueWithConflicts({
  client,
  driveConfig,
  topics,
  activeFolderId,
  allFiles,
  uploadFile,
  deleteFile,
  triggerToast,
}: UseUploadQueueArgs) {
  const [conflict, setConflict] = useState<PendingConflict | null>(null);
  const resolverRef = useRef<PendingConflict["resolve"] | null>(null);

  const askConflict = useCallback(
    (file: File, existingFile: DriveFile, remainingCount: number) =>
      new Promise<{ action: ConflictResolution; applyToAll: boolean }>((resolve) => {
        resolverRef.current = resolve;
        setConflict({ file, existingFile, remainingCount, resolve });
      }),
    []
  );

  const resolveConflict = useCallback((action: ConflictResolution, applyToAll: boolean) => {
    const r = resolverRef.current;
    resolverRef.current = null;
    setConflict(null);
    r?.({ action, applyToAll });
  }, []);

  const uploadEntries = useCallback(
    async (entries: UploadEntryInput[], explicitTopicId?: number | null) => {
      if (!client || !driveConfig || entries.length === 0) return;

      const resolvedTopicId =
        explicitTopicId !== undefined && explicitTopicId !== null
          ? explicitTopicId
          : resolveUploadTargetFolder(activeFolderId, topics).id;
      const targetTitle =
        topics.find((t) => t.id === resolvedTopicId)?.title ||
        resolveUploadTargetFolder(activeFolderId, topics).title;

      const folderFiles = allFiles.filter((f) => f.topicId === resolvedTopicId);
      const existingByName = new Map<string, DriveFile>();
      const knownNames = new Set<string>();
      for (const f of folderFiles) {
        knownNames.add(f.name.toLowerCase());
        existingByName.set(f.name.toLowerCase(), f);
      }

      const planned: Array<{
        entry: UploadEntryInput;
        overrideFileName?: string;
        replaceTarget?: DriveFile;
      }> = [];
      let applyAllAction: ConflictResolution | null = null;

      for (let i = 0; i < entries.length; i += 1) {
        const entry = entries[i];
        const duplicate = existingByName.get(entry.file.name.toLowerCase());
        if (!duplicate) {
          knownNames.add(entry.file.name.toLowerCase());
          planned.push({ entry });
          continue;
        }
        const decision =
          applyAllAction ??
          (await (async () => {
            const res = await askConflict(entry.file, duplicate, entries.length - i - 1);
            if (res.applyToAll) applyAllAction = res.action;
            return res.action;
          })());

        if (decision === "skip") continue;
        if (decision === "keep_both") {
          const overrideFileName = buildRenamedCopyName(entry.file.name, knownNames);
          knownNames.add(overrideFileName.toLowerCase());
          planned.push({ entry, overrideFileName });
        } else {
          planned.push({ entry, replaceTarget: duplicate });
        }
      }

      if (planned.length === 0) {
        triggerToast("Upload skipped.", "info");
        return;
      }

      const encryptionPassphrase = getActiveEncryptionPassphrase() || undefined;
      let currentConfig = driveConfig;
      let currentTopicId = resolvedTopicId;
      let failures = 0;

      for (const item of planned) {
        try {
          const outcome = await uploadFile(client, currentConfig, currentTopicId, item.entry.file, {
            subPath: item.entry.subPath,
            overrideFileName: item.overrideFileName,
            encryptionPassphrase,
          });
          currentConfig = outcome.config;
          currentTopicId = outcome.topicId;
          if (item.replaceTarget) {
            await deleteFile(client, currentConfig, item.replaceTarget).catch(() => {});
          }
        } catch {
          failures += 1;
        }
      }

      const succeeded = planned.length - failures;
      if (failures > 0) {
        triggerToast(`${failures} of ${planned.length} upload(s) failed in ${targetTitle}.`, "error");
      } else if (succeeded > 0) {
        triggerToast(
          `Uploaded ${succeeded} file${succeeded === 1 ? "" : "s"} to ${targetTitle}.`,
          "success"
        );
      }
    },
    [client, driveConfig, activeFolderId, topics, allFiles, askConflict, uploadFile, deleteFile, triggerToast]
  );

  return {
    conflictFile: conflict?.file || null,
    conflictExistingFile: conflict?.existingFile || null,
    conflictRemainingCount: conflict?.remainingCount || 0,
    resolveConflict,
    closeConflict: () => resolveConflict("skip", false),
    uploadEntries,
  };
}
