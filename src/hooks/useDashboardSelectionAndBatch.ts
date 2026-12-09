import { useState, useRef } from "react";
import type { DriveFile } from "../types";

interface UseDashboardSelectionArgs {
  activeFolderId: number | null;
  files: DriveFile[];
  allFiles: DriveFile[];
  displayedFiles: DriveFile[];
  matchingFiles: DriveFile[];
  onDownload: (file: DriveFile) => void | Promise<void>;
  onDownloadFilesBatch?: (files: DriveFile[]) => Promise<void>;
  onDeleteFilesBatch: (files: DriveFile[]) => Promise<boolean>;
  triggerConfirm?: (title: string, msg: string, onConfirm: () => void | Promise<void>) => void;
  triggerToast?: (msg: string, type?: "success" | "error" | "info") => void;
}

export function useDashboardSelectionAndBatch({
  activeFolderId,
  files,
  allFiles,
  displayedFiles,
  matchingFiles,
  onDownload,
  onDownloadFilesBatch,
  onDeleteFilesBatch,
  triggerConfirm,
  triggerToast,
}: UseDashboardSelectionArgs) {
  const [selectionState, setSelectionState] = useState<{
    folderId: number | null;
    ids: Set<number>;
  }>({ folderId: activeFolderId, ids: new Set() });

  const selectedFileIds =
    selectionState.folderId === activeFolderId ? selectionState.ids : new Set<number>();

  const lastSelectedIdRef = useRef<number | null>(null);

  const handleToggleSelect = (id: number, shiftKey = false) => {
    const anchorId = lastSelectedIdRef.current;
    lastSelectedIdRef.current = id;
    setSelectionState((prevState) => {
      const prev = prevState.folderId === activeFolderId ? prevState.ids : new Set<number>();
      const copy = new Set(prev);
      if (shiftKey && anchorId !== null) {
        const a = displayedFiles.findIndex((f) => f.id === anchorId);
        const b = displayedFiles.findIndex((f) => f.id === id);
        if (a !== -1 && b !== -1) {
          const [start, end] = a <= b ? [a, b] : [b, a];
          for (let i = start; i <= end; i++) copy.add(displayedFiles[i].id);
          return { folderId: activeFolderId, ids: copy };
        }
      }
      if (copy.has(id)) copy.delete(id);
      else copy.add(id);
      return { folderId: activeFolderId, ids: copy };
    });
  };

  const handleToggleSelectAll = () => {
    const filesToSelect = activeFolderId === null ? matchingFiles : displayedFiles;
    setSelectionState((prevState) => {
      const prev = prevState.folderId === activeFolderId ? prevState.ids : new Set<number>();
      const allSelected = filesToSelect.length > 0 && filesToSelect.every((f) => prev.has(f.id));
      const copy = new Set(prev);
      if (allSelected) filesToSelect.forEach((f) => copy.delete(f.id));
      else filesToSelect.forEach((f) => copy.add(f.id));
      return { folderId: activeFolderId, ids: copy };
    });
  };

  const clearSelection = () => setSelectionState({ folderId: activeFolderId, ids: new Set() });

  const selectedFiles = (activeFolderId === null ? allFiles : files).filter((f) =>
    selectedFileIds.has(f.id)
  );

  const handleBatchDelete = () => {
    if (selectedFiles.length === 0) return;
    if (triggerConfirm) {
      triggerConfirm(
        "Delete Selected Files",
        `Are you sure you want to remove all ${selectedFiles.length} selected files?`,
        async () => {
          const ok = await onDeleteFilesBatch(selectedFiles);
          if (ok) {
            clearSelection();
            triggerToast?.("Successfully removed selected files.", "success");
          } else {
            triggerToast?.("Failed to remove some selected files.", "error");
          }
        }
      );
    }
  };

  const handleBatchDownload = async () => {
    if (selectedFiles.length === 0) return;
    if (onDownloadFilesBatch) {
      await onDownloadFilesBatch(selectedFiles);
      clearSelection();
      return;
    }
    for (const file of selectedFiles) {
      try {
        await onDownload(file);
      } catch {
        // ignore single file failure
      }
    }
    clearSelection();
  };

  return {
    selectedFileIds,
    selectedFiles,
    handleToggleSelect,
    handleToggleSelectAll,
    clearSelection,
    handleBatchDelete,
    handleBatchDownload,
  };
}
