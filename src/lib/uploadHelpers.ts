import type { UploadProgress } from "../types";

export interface UploadPauseController {
  isPaused: () => boolean;
  pause: () => void;
  resume: () => void;
  waitWhilePaused: (signal?: AbortSignal) => Promise<void>;
}

export function createUploadPauseController(): UploadPauseController {
  let paused = false;
  const waiters: Array<() => void> = [];

  return {
    isPaused: () => paused,
    pause: () => {
      paused = true;
    },
    resume: () => {
      if (!paused) return;
      paused = false;
      while (waiters.length > 0) {
        waiters.shift()?.();
      }
    },
    waitWhilePaused: (signal?: AbortSignal) => {
      if (!paused) return Promise.resolve();
      return new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
          reject(new DOMException("Upload cancelled", "AbortError"));
          return;
        }
        const onWake = () => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        };
        const onAbort = () => {
          const idx = waiters.indexOf(onWake);
          if (idx >= 0) waiters.splice(idx, 1);
          reject(new DOMException("Upload cancelled", "AbortError"));
        };
        waiters.push(onWake);
        signal?.addEventListener("abort", onAbort, { once: true });
      });
    },
  };
}

export function getAdaptiveUploadConfig(): { segments: number; partSizeKb: number; requestsPerConnection: number } {
  const nav = typeof navigator !== "undefined" ? (navigator as any) : null;
  const effectiveType: string = nav?.connection?.effectiveType || "";
  const isMobile = typeof window !== "undefined" && window.innerWidth < 768;

  if (effectiveType === "slow-2g" || effectiveType === "2g") {
    return { segments: 1, partSizeKb: 128, requestsPerConnection: 2 };
  }
  if (effectiveType === "3g" || isMobile) {
    return { segments: 2, partSizeKb: 256, requestsPerConnection: 4 };
  }
  return { segments: 3, partSizeKb: 512, requestsPerConnection: 8 };
}

export function buildUploadFingerprint(chatId: string, topicId: number, file: File): string {
  return `${chatId}:${topicId}:${file.name}:${file.size}:${file.lastModified || 0}`;
}

export class EwmaSpeedTracker {
  private lastSampleAt = performance.now();
  private lastSampleBytes = 0;
  private ewmaBps = 0;

  sample(totalBytes: number, totalFileBytes: number): { speedBps: number; etaSeconds?: number } {
    const now = performance.now();
    const dt = (now - this.lastSampleAt) / 1000;
    const dBytes = totalBytes - this.lastSampleBytes;

    if (dt >= 0.15 && dBytes >= 0) {
      const instant = dBytes / dt;
      this.ewmaBps = this.ewmaBps === 0 ? instant : 0.35 * instant + 0.65 * this.ewmaBps;
      this.lastSampleAt = now;
      this.lastSampleBytes = totalBytes;
    }

    const speedBps = Math.max(0, Math.round(this.ewmaBps));
    const remaining = Math.max(0, totalFileBytes - totalBytes);
    const etaSeconds = speedBps > 0 && remaining > 0 ? Math.ceil(remaining / speedBps) : undefined;
    return { speedBps, etaSeconds };
  }
}

export function aggregateBatchUploadProgress(uploads: UploadProgress[]): {
  activeCount: number;
  totalBytes: number;
  uploadedBytes: number;
  totalSpeed: number;
  percent: number;
} {
  const active = uploads.filter((u) => u.status !== "done");
  const totalBytes = active.reduce((sum, u) => sum + Math.max(0, u.totalBytes), 0);
  const uploadedBytes = active.reduce((sum, u) => sum + Math.max(0, Math.min(u.uploadedBytes, u.totalBytes)), 0);
  const totalSpeed = active.reduce((sum, u) => sum + (u.speedBps || 0), 0);
  const percent = totalBytes > 0 ? Math.min(100, Math.round((uploadedBytes / totalBytes) * 100)) : 0;
  return { activeCount: active.length, totalBytes, uploadedBytes, totalSpeed, percent };
}
