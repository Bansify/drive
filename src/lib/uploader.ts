import { TelegramClient } from "@mtcute/web";
import type { UploadProgress, DriveConfig } from "../types";
import { buildManifest } from "./manifest";
import { getHelperClient, ensureConnected } from "./client";
import { generateAnyThumbnail } from "./thumbnailGenerators";
import { checkDriveGroupHealth } from "./radar";
import {
  DriveGroupMissingError,
  TopicMissingError,
  extractTelegramErrorText,
  isAbortError,
  isDriveGroupMissingError,
  isTopicMissingError,
} from "./driveErrors";

function renderScaledThumbnail(
  source: HTMLVideoElement | HTMLImageElement,
  srcWidth: number,
  srcHeight: number,
  fallbackWidth: number,
  fallbackHeight: number
): Promise<Blob | null> {
  const maxDim = 640;
  let width = srcWidth || fallbackWidth;
  let height = srcHeight || fallbackHeight;

  if (width > maxDim || height > maxDim) {
    if (width > height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.9);
  });
}

export async function generateVideoThumbnail(file: File | Blob): Promise<Blob | null> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    const url = URL.createObjectURL(file);
    video.src = url;
    video.muted = true;
    video.playsInline = true;

    const finish = (blob: Blob | null) => {
      clearTimeout(timeout);
      URL.revokeObjectURL(url);
      resolve(blob);
    };
    const timeout = setTimeout(() => finish(null), 5000);

    video.onloadeddata = () => {
      video.currentTime = Math.min(1.0, video.duration / 2 || 0);
    };
    video.onseeked = () => {
      void renderScaledThumbnail(video, video.videoWidth, video.videoHeight, 640, 360).then(finish);
    };
    video.onerror = () => finish(null);
  });
}

export async function generateImageThumbnail(file: File | Blob): Promise<Blob | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.src = url;

    const finish = (blob: Blob | null) => {
      clearTimeout(timeout);
      URL.revokeObjectURL(url);
      resolve(blob);
    };
    const timeout = setTimeout(() => finish(null), 5000);

    img.onload = () => {
      void renderScaledThumbnail(img, img.width, img.height, 640, 640).then(finish);
    };
    img.onerror = () => finish(null);
  });
}

async function runWithConcurrency<T>(
  tasks: (() => Promise<T>)[],
  concurrency: number,
  signal?: AbortSignal
): Promise<T[]> {
  const results: T[] = [];
  let index = 0;
  async function worker() {
    while (index < tasks.length) {
      if (signal?.aborted) {
        throw new DOMException("Upload cancelled", "AbortError");
      }
      const i = index++;
      results[i] = await tasks[i]();
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }).map(() => worker());
  await Promise.all(workers);
  return results;
}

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

function getDynamicUploadConcurrency() {
  // Three independent chunks keep typical broadband uploads saturated while
  // staying below the rate at which Telegram commonly starts flood-waiting.
  return { segments: 3 };
}

/**
 * Upload a single blob chunk as a document to the topic.
 */
async function uploadChunk(
  client: TelegramClient,
  chatId: number,
  topicId: number,
  blob: Blob,
  partIndex: number,
  fileName: string,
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
    partSize: 512,
    requestsPerConnection: 8,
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

/**
 * Default upload chunk size: 500 MB (524,288,000 bytes) for all files.
 */
export function getUploadChunkSize(_fileSize?: number): number {
  const MB = 1024 * 1024;
  return 500 * MB;
}

/**
 * Orchestrate a full segmented file upload.
 */
export async function uploadFile(
  client: TelegramClient,
  config: DriveConfig,
  topicId: number,
  file: File,
  onProgress?: (p: UploadProgress) => void,
  fileId?: string,
  signal?: AbortSignal
): Promise<void> {
  const uploadChunkSize = getUploadChunkSize(file.size);
  const totalChunks = Math.ceil(file.size / uploadChunkSize);
  const finalFileId = fileId || `${file.name}-${Date.now()}`;
  const chatIdNumber = Number(config.chatId);

  const chunkProgress = new Float64Array(totalChunks);
  let currentStatus: UploadProgress["status"] = "preparing";
  let currentError: string | undefined;
  const startedAt = performance.now();

  const uploadedMsgIds: number[] = [];

  const emitProgress = () => {
    const totalUploadedBytes = chunkProgress.reduce((a, b) => a + b, 0);
    const elapsedSeconds = Math.max((performance.now() - startedAt) / 1000, 0.001);
    const speedBps = totalUploadedBytes > 0 ? totalUploadedBytes / elapsedSeconds : 0;

    onProgress?.({
      fileId: finalFileId,
      fileName: file.name,
      totalChunks,
      uploadedChunks: chunkProgress.filter((p, idx) => p >= Math.min(uploadChunkSize, file.size - idx * uploadChunkSize)).length,
      totalBytes: file.size,
      uploadedBytes: totalUploadedBytes,
      status: currentStatus,
      error: currentError,
      speedBps,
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
    const { segments } = getDynamicUploadConcurrency();

    // Start background thumbnail upload in parallel with chunk upload tasks
    const thumbPromise = (async (): Promise<number | undefined> => {
      try {
        if (typeof document === "undefined") return undefined;
        const thumbBlob = await generateAnyThumbnail(file, file.name);
        if (!thumbBlob) return undefined;

        const thumbFile = new File([thumbBlob], `${file.name}.thumb.jpg`);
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
      const blob = file.slice(start, end);

      let attempts = 0;
      while (attempts < 10) {
        if (signal?.aborted) {
          throw new DOMException("Upload cancelled", "AbortError");
        }
        try {
          currentStatus = "uploading";
          await ensureConnected();
          const activeClient = i % 6 === 0 ? client : await getHelperClient(i % 6);
          const msgId = await uploadChunk(
            activeClient,
            chatIdNumber,
            topicId,
            blob,
            i,
            file.name,
            (uploaded, _total) => {
              chunkProgress[i] = Math.max(chunkProgress[i], uploaded);
            },
            signal
          );
          if (signal?.aborted) {
            activeClient.deleteMessagesById(chatIdNumber, [msgId]).catch(() => {});
            throw new DOMException("Upload cancelled", "AbortError");
          }
          uploadedMsgIds.push(msgId);
          chunkProgress[i] = blob.size;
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
            const wait = floodWaitSeconds;
            console.warn(`FloodWait: sleeping ${wait}s then retrying chunk ${i}`);
            await new Promise((r) => setTimeout(r, wait * 1000));
            attempts++;
            continue;
          }
          attempts++;
          if (attempts < 10) {
            console.warn(`Upload chunk ${i} failed (attempt ${attempts}), retrying...`, err);
            await ensureConnected();
            await new Promise((r) => setTimeout(r, 1000 * Math.min(attempts, 5)));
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

    const manifestJson = buildManifest(file.name, file.size, chunkMsgIds, thumbMsgId, uploadChunkSize);

    await client.sendText(chatIdNumber, manifestJson, {
      replyTo: topicId,
    });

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
