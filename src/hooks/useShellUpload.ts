import { useCallback, useRef, type ChangeEvent } from "react";
import type { TelegramClient } from "@mtcute/web";
import type { DriveConfig, TopicFolder } from "../types";

interface UseShellUploadArgs {
  client: TelegramClient | null;
  driveConfig: DriveConfig | null;
  activeFolderId: number | null;
  topics: TopicFolder[];
  uploadFile: (client: TelegramClient, config: DriveConfig, topicId: number, file: File) => Promise<unknown>;
  onUploadEntries?: (entries: Array<{ file: File }>) => Promise<void>;
  triggerToast: (message: string, type?: "success" | "error" | "info") => void;
}

export function resolveUploadTargetFolder(
  activeFolderId: number | null,
  topics: TopicFolder[]
): { id: number; title: string } {
  if (activeFolderId !== null) {
    const active = topics.find((t) => t.id === activeFolderId);
    return { id: activeFolderId, title: active?.title || "Active folder" };
  }
  const general = topics.find((t) => t.id === 1 || t.title.toLowerCase() === "general");
  if (general) return { id: general.id, title: general.title };
  const nonTrash = topics.find((t) => !t.isTrash && t.title.toLowerCase() !== "trash");
  if (nonTrash) return { id: nonTrash.id, title: nonTrash.title };
  if (topics.length > 0) return { id: topics[0].id, title: topics[0].title };
  return { id: 1, title: "General" };
}

/**
 * Owns the design-system upload affordance: hidden <input type="file"> trigger
 * shared by the Drive shell "Upload" pill and the floating action button.
 */
export function useShellUpload({
  client,
  driveConfig,
  activeFolderId,
  topics,
  uploadFile,
  onUploadEntries,
  triggerToast,
}: UseShellUploadArgs) {
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const triggerUpload = useCallback(() => {
    if (!client || !driveConfig) {
      triggerToast("Connect your Drive vault before uploading files.", "info");
      return;
    }
    uploadInputRef.current?.click();
  }, [client, driveConfig, triggerToast]);

  const handleUploadInput = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const chosen = Array.from(event.target.files || []);
      event.target.value = "";
      if (!client || !driveConfig || chosen.length === 0) return;
      if (onUploadEntries) {
        await onUploadEntries(chosen.map((file) => ({ file })));
        return;
      }
      const target = resolveUploadTargetFolder(activeFolderId, topics);
      const results = await Promise.allSettled(chosen.map((f) => uploadFile(client, driveConfig, target.id, f)));
      const failed = results.filter((r) => r.status === "rejected").length;
      if (failed > 0) triggerToast(`${failed} of ${chosen.length} upload(s) failed. Check the folder and try again.`, "error");
      else triggerToast(`Uploaded ${chosen.length} file${chosen.length === 1 ? "" : "s"} to ${target.title}.`, "success");
    },
    [client, driveConfig, activeFolderId, topics, uploadFile, onUploadEntries, triggerToast]
  );

  return { uploadInputRef, triggerUpload, handleUploadInput };
}
