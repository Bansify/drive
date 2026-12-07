import { useCallback, useRef, type ChangeEvent } from "react";
import type { TelegramClient } from "@mtcute/web";
import type { DriveConfig } from "../types";

interface UseShellUploadArgs {
  client: TelegramClient | null;
  driveConfig: DriveConfig | null;
  activeFolderId: number | null;
  uploadFile: (client: TelegramClient, config: DriveConfig, topicId: number, file: File) => Promise<unknown>;
  triggerToast: (message: string, type?: "success" | "error" | "info") => void;
}

/**
 * Owns the design-system upload affordance: hidden <input type="file"> trigger
 * shared by the Drive shell "Upload" pill and the floating action button.
 */
export function useShellUpload({ client, driveConfig, activeFolderId, uploadFile, triggerToast }: UseShellUploadArgs) {
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const triggerUpload = useCallback(() => {
    if (activeFolderId === null) {
      triggerToast("Open a folder first — uploads go into the folder you are viewing.", "info");
      return;
    }
    uploadInputRef.current?.click();
  }, [activeFolderId, triggerToast]);

  const handleUploadInput = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const chosen = Array.from(event.target.files || []);
      event.target.value = "";
      if (!client || !driveConfig || activeFolderId === null || chosen.length === 0) return;
      const results = await Promise.allSettled(chosen.map((f) => uploadFile(client, driveConfig, activeFolderId, f)));
      const failed = results.filter((r) => r.status === "rejected").length;
      if (failed > 0) triggerToast(`${failed} of ${chosen.length} upload(s) failed. Check the folder and try again.`, "error");
      else triggerToast(`Uploaded ${chosen.length} file${chosen.length === 1 ? "" : "s"}.`, "success");
    },
    [client, driveConfig, activeFolderId, uploadFile, triggerToast]
  );

  return { uploadInputRef, triggerUpload, handleUploadInput };
}
