import { TelegramClient } from "@mtcute/web";
import type { UploadProgress, DriveConfig, ChunkEncryptionMeta } from "../types";
import { buildManifest } from "./manifest";
import { getHelperClient, ensureConnected } from "./client";
import { generateAnyThumbnail } from "./thumbnailGenerators";
import { checkDriveGroupHealth } from "./radar";
import { runWithConcurrency, sha256Hex, sleep } from "./async";
import { createChunkEncryptionMeta, encryptChunkBlob } from "./cryptoChunks";
import {
  clearUploadResumeState,
  loadUploadResumeState,
  saveUploadResumeState,
} from "./db";
import {
  EwmaSpeedTracker,
  buildUploadFingerprint,
  getAdaptiveUploadConfig,
  type UploadPauseController,
} from "./uploadHelpers";
import {
  DriveGroupMissingError,
  TopicMissingError,
  extractTelegramErrorText,
  isAbortError,
  isDriveGroupMissingError,
  isTopicMissingError,
} from "./driveErrors";

export { generateImageThumbnail, generateVideoThumbnail } from "./thumbnailCanvas";

function getErrorMessage(err: unknown) {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err && "message" in err) {
    const message = (err as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return "Upload failed";
}

function getFloodWaitSeconds(err: unknown) {
  if (typeof err !== "object" || !err || !("errorMessage" in err)) return null;
  const errorMessage = (err as { errorMessage?: unknown }).errorMessage;
  if (typeof errorMessage !== "string" || !errorMessage.startsWith("FLOOD_WAIT_")) return null;
  return parseInt(errorMessage.split("_").pop() || "", 10) || 30;
}

async function uploadChunk(
  client: TelegramClient,
  chatId: number,
  topicId: number,
  blob: Blob,
  partIndex: number,
  fileName: string,
  partSizeKb: number,
  requestsPerConnection: number,
  onChunkProgress?: (uploaded: number, total: number) => void,
  signal?: AbortSignal
): Promise<number> {
  const chunkFileName = `${fileName}.part${String(partIndex).padStart(4, "0")}`;
  const fileToUpload = new File([blob], chunkFileName);

  if (signal?.aborted) {
    throw new DOMException("Upload cancelled", "AbortError");
  }

  const uploadedFile = await client.uploadFile({
    file: fileToUpload,
    fileName: chunkFileName,
    fileSize: fileToUpload.size,
    partSize: partSizeKb,
    requestsPerConnection,
    progressCallback: (uploaded, total) => {
      onChunkProgress?.(uploaded, total);
    },
    abortSignal: signal,
  });

  const msg = await client.sendMedia(
    chatId,
    {
      type: "document",
      file: uploadedFile,
      fileName: chunkFileName,
      fileMime: "application/octet-stream",
    },
    {
      replyTo: topicId,
    }
  );

  if (signal?.aborted) {
    throw new DOMException("Upload cancelled", "AbortError");
  }

  return msg.id;
}

export function getUploadChunkSize(_fileSize?: number): number {
  const MB = 1024 * 1024;
  return 500 * MB;
}

export interface UploadFileOptions {
  pauseController?: UploadPauseController;
  encryptionPassphrase?: string | null;
  subPath?: string;
  tags?: string[];
  overrideFileName?: string;
}

export async function uploadFile(
  client: TelegramClient,
  config: DriveConfig,
  topicId: number,
  file: File,
  onProgress?: (p: UploadProgress) => void,
  fileId?: string,
  signal?: AbortSignal,
  options?: UploadFileOptions
): Promise<void> {
  const targetName = options?.overrideFileName?.trim() || file.name;
  const uploadChunkSize = getUploadChunkSize(file.size);
  const totalChunks = Math.max(1, Math.ceil(file.size / uploadChunkSize));
  const finalFileId = fileId || `${targetName}-${Date.now()}`;
  const chatIdNumber = Number(config.chatId);

  const chunkProgress = new Float64Array(totalChunks);
  let currentStatus: UploadProgress["status"] = "preparing";
  let currentError: string | undefined;
  let rateLimitSeconds: number | undefined;
  const speedTracker = new EwmaSpeedTracker();
  const fingerprint = buildUploadFingerprint(config.chatId, topicId, file);
  const uploadedMsgIds: number[] = [];

  const emitProgress = () => {
    const totalUploadedBytes = chunkProgress.reduce((a, b) => a + b, 0);
    const { speedBps, etaSeconds } = currentStatus === "paused" || currentStatus === "rate_limited"
      ? { speedBps: 0, etaSeconds: undefined }
      : speedTracker.sample(totalUploadedBytes, file.size);

    onProgress?.({
      fileId: finalFileId,
      fileName: targetName,
      totalChunks,
      uploadedChunks: chunkProgress.filter((p, idx) => {
        const expected = idx * uploadChunkSize < file.size ? Math.min(uploadChunkSize, file.size - idx * uploadChunkSize) : 0;
        return p >= expected && (expected > 0 || file.size === 0);
      }).length,
      totalBytes: file.size,
      uploadedBytes: totalUploadedBytes,
      status: options?.pauseController?.isPaused() && currentStatus === "uploading" ? "paused" : currentStatus,
      error: currentError,
      speedBps,
      etaSeconds,
      rateLimitSeconds,
      paused: options?.pauseController?.isPaused() || false,
    });
  };

  let progressInterval: ReturnType<typeof setInterval> | null = null;

  let abortPromise: Promise<never> | null = null;
  let abortHandler: (() => void) | null = null;
  if (signal) {
    abortPromise = new Promise((_, reject) => {
      abortHandler = () => reject(new DOMException("Upload cancelled", "AbortError"));
      signal.addEventListener("abort", abortHandler);
    });
  }

  try {
    if (signal?.aborted) {
      throw new DOMException("Upload cancelled", "AbortError");
    }

    if (!config?.chatId || !Number.isFinite(chatIdNumber)) {
      throw new DriveGroupMissingError("CHAT_ID_INVALID", config?.chatId);
    }

    if (typeof (client as any).getFullChat === "function" || typeof (client as any).call === "function") {
      await ensureConnected();
      const health = await checkDriveGroupHealth(client, config);
      if (health.status === "missing") {
        throw new DriveGroupMissingError(health.reason, config.chatId);
      }
    }

    progressInterval = setInterval(emitProgress, 250);
    emitProgress();
    const { segments, partSizeKb, requestsPerConnection } = getAdaptiveUploadConfig();
    const resumeState = typeof indexedDB !== "undefined" ? await loadUploadResumeState(fingerprint) : null;
    const resumedMsgIds: number[] = resumeState?.chunkMsgIds?.length === totalChunks ? [...resumeState.chunkMsgIds] : new Array(totalChunks).fill(0);
    const chunkSizes: number[] = resumeState?.chunkSizes?.length === totalChunks ? [...resumeState.chunkSizes] : new Array(totalChunks).fill(0);
    let encryptionMeta: ChunkEncryptionMeta | undefined = options?.encryptionPassphrase
      ? createChunkEncryptionMeta()
      : undefined;
    const fileSha256 = file.size > 0 && file.size <= 32 * 1024 * 1024 && typeof crypto?.subtle !== "undefined"
      ? await sha256Hex(await file.arrayBuffer()).catch(() => undefined)
      : undefined;

    // Start background thumbnail upload in parallel with chunk upload tasks
    const thumbPromise = (async (): Promise<number | undefined> => {
      if (resumeState?.thumbMsgId) return resumeState.thumbMsgId;
      try {
        if (typeof document === "undefined" || signal?.aborted || file.size === 0) return undefined;
        const thumbBlob = await generateAnyThumbnail(file, targetName);
        if (!thumbBlob || signal?.aborted) return undefined;

        const thumbFile = new File([thumbBlob], `${targetName}.thumb.jpg`);
        const uploadedThumb = await client.uploadFile({
          file: thumbFile,
          fileName: thumbFile.name,
          fileSize: thumbFile.size,
        });
        const thumbMsg = await client.sendMedia(
          chatIdNumber,
          {
            type: "document",
            file: uploadedThumb,
            fileName: thumbFile.name,
            fileMime: "image/jpeg",
          },
          {
            replyTo: topicId,
          }
        );

        uploadedMsgIds.push(thumbMsg.id);
        return thumbMsg.id;
      } catch (thumbErr) {
        console.warn("Background thumbnail upload failed, proceeding without thumb:", thumbErr);
        return undefined;
      }
    })();

    const tasks = Array.from({ length: totalChunks }).map((_, i) => async () => {
      if (signal?.aborted) {
        throw new DOMException("Upload cancelled", "AbortError");
      }
      const start = i * uploadChunkSize;
      const end = Math.min(start + uploadChunkSize, file.size);
      const rawSlice = file.size === 0 ? new Blob([new Uint8Array(0)]) : file.slice(start, end);
      chunkSizes[i] = rawSlice.size;

      if (resumedMsgIds[i] > 0) {
        chunkProgress[i] = rawSlice.size;
        return { index: i, msgId: resumedMsgIds[i] };
      }

      let uploadBlob = rawSlice;
      if (options?.encryptionPassphrase && rawSlice.size > 0) {
        const enc = await encryptChunkBlob(rawSlice, options.encryptionPassphrase, i, encryptionMeta);
        uploadBlob = enc.blob;
        encryptionMeta = enc.meta;
      }

      let attempts = 0;
      while (attempts < 10) {
        if (options?.pauseController?.isPaused()) {
          currentStatus = "paused";
          emitProgress();
          await options.pauseController.waitWhilePaused(signal);
        }
        if (signal?.aborted) {
          throw new DOMException("Upload cancelled", "AbortError");
        }
        try {
          currentStatus = "uploading";
          rateLimitSeconds = undefined;
          await ensureConnected();
          const activeClient = i % 6 === 0 ? client : await getHelperClient(i % 6);
          const msgId = await uploadChunk(
            activeClient,
            chatIdNumber,
            topicId,
            uploadBlob,
            i,
            targetName,
            partSizeKb,
            requestsPerConnection,
            (uploaded, _total) => {
              chunkProgress[i] = Math.min(rawSlice.size, Math.max(chunkProgress[i], uploaded));
            },
            signal
          );
          if (signal?.aborted) {
            activeClient.deleteMessagesById(chatIdNumber, [msgId]).catch(() => {});
            throw new DOMException("Upload cancelled", "AbortError");
          }
          uploadedMsgIds.push(msgId);
          resumedMsgIds[i] = msgId;
          chunkProgress[i] = rawSlice.size;
          if (typeof indexedDB !== "undefined") {
            void saveUploadResumeState({
              fingerprint,
              chunkMsgIds: resumedMsgIds,
              chunkSizes,
              updatedAt: Date.now(),
            });
          }
          return { index: i, msgId };
        } catch (err: unknown) {
          if (signal?.aborted || isAbortError(err)) {
            throw err instanceof Error ? err : new DOMException("Upload cancelled", "AbortError");
          }
          if (isDriveGroupMissingError(err)) {
            chunkProgress.fill(0);
            currentStatus = "error";
            currentError = getErrorMessage(err);
            emitProgress();
            throw err instanceof DriveGroupMissingError
              ? err
              : new DriveGroupMissingError(extractTelegramErrorText(err), config.chatId, err);
          }
          if (isTopicMissingError(err)) {
            chunkProgress.fill(0);
            currentStatus = "error";
            currentError = getErrorMessage(err);
            emitProgress();
            throw err instanceof TopicMissingError
              ? err
              : new TopicMissingError(extractTelegramErrorText(err), topicId, err);
          }
          const floodWaitSeconds = getFloodWaitSeconds(err);
          if (floodWaitSeconds !== null) {
            currentStatus = "rate_limited";
            for (let rem = floodWaitSeconds; rem > 0; rem--) {
              rateLimitSeconds = rem;
              emitProgress();
              await sleep(1000, signal);
            }
            rateLimitSeconds = undefined;
            attempts++;
            continue;
          }
          attempts++;
          if (attempts < 10) {
            console.warn(`Upload chunk ${i} failed (attempt ${attempts}), retrying...`, err);
            await ensureConnected();
            await sleep(1000 * Math.min(attempts, 5), signal);
            continue;
          }
          currentStatus = "error";
          currentError = getErrorMessage(err);
          emitProgress();
          throw err;
        }
      }
      currentStatus = "error";
      currentError = `Failed to upload chunk ${i}`;
      emitProgress();
      throw new Error(`Failed to upload chunk ${i}`);
    });

    let results: any[];
    const uploadPromise = runWithConcurrency(tasks, segments, signal);
    if (abortPromise) {
      results = await Promise.race([uploadPromise, abortPromise]);
    } else {
      results = await uploadPromise;
    }
    results.sort((a, b) => a.index - b.index);
    const chunkMsgIds = results.map((r) => r.msgId);

    if (signal?.aborted) {
      throw new DOMException("Upload cancelled", "AbortError");
    }

    currentStatus = "finalizing";
    emitProgress();

    // Await background thumbnail completion with a safety timeout fallback
    let thumbTimeoutId: ReturnType<typeof setTimeout> | null = null;
    const thumbMsgId = await Promise.race([
      thumbPromise.finally(() => {
        if (thumbTimeoutId !== null) clearTimeout(thumbTimeoutId);
      }),
      new Promise<undefined>((r) => {
        thumbTimeoutId = setTimeout(() => r(undefined), 10000);
      }),
    ]);

    const manifestJson = buildManifest(
      targetName,
      file.size,
      chunkMsgIds,
      thumbMsgId,
      uploadChunkSize,
      {
        chunkSizes,
        ...(fileSha256 ? { sha256: fileSha256 } : {}),
        ...(options?.subPath ? { subPath: options.subPath } : {}),
        ...(options?.tags?.length ? { tags: options.tags } : {}),
        ...(encryptionMeta ? { encrypted: encryptionMeta } : {}),
      }
    );

    await client.sendText(chatIdNumber, manifestJson, {
      replyTo: topicId,
    });

    if (typeof indexedDB !== "undefined") {
      void clearUploadResumeState(fingerprint);
    }

    currentStatus = "done";
    emitProgress();
  } catch (err: unknown) {
    const isAbort = Boolean(signal?.aborted || isAbortError(err));
    const groupMissing = !isAbort && isDriveGroupMissingError(err);
    const topicMissing = !isAbort && isTopicMissingError(err);

    if (isAbort) {
      chunkProgress.fill(0);
      currentStatus = "error";
      currentError = "Upload cancelled";
      emitProgress();
    } else {
      if (groupMissing || topicMissing) {
        chunkProgress.fill(0);
      }
      currentStatus = "error";
      currentError = getErrorMessage(err);
      emitProgress();
    }

    if (uploadedMsgIds.length > 0 && !groupMissing) {
      client.deleteMessagesById(chatIdNumber, uploadedMsgIds).catch((deleteErr) => {
        console.warn("Failed to delete orphaned chunks after cancellation:", deleteErr);
      });
    }

    if (groupMissing && !(err instanceof DriveGroupMissingError)) {
      throw new DriveGroupMissingError(extractTelegramErrorText(err), config.chatId, err);
    }
    if (topicMissing && !(err instanceof TopicMissingError)) {
      throw new TopicMissingError(extractTelegramErrorText(err), topicId, err);
    }

    throw err;
  } finally {
    if (signal && abortHandler) {
      signal.removeEventListener("abort", abortHandler);
    }
    if (progressInterval) {
      clearInterval(progressInterval);
    }
  }
}
