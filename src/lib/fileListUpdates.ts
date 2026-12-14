/**
 * Pure list updates for the file grid.
 *
 * These exist because the grid is a single list for whatever folder is open: a
 * move or a copy must change the visible rows correctly without knowing about
 * Telegram. Keeping them pure makes the behaviour testable outside React.
 */

import type { DriveFile } from "../types";

/**
 * Remove `movedFile`'s old row and show it only when the open folder is the
 * destination. The old inline filter compared every untouched row's topicId with
 * the source folder, so it dropped every other file in the list as well.
 */
export function applyMoveToVisibleFiles(
  previous: DriveFile[],
  movedFile: DriveFile,
  sourceFileId: number,
  targetFolderId: number,
  activeTopicId: number | null
): DriveFile[] {
  const remaining = previous.filter((file) => file.id !== sourceFileId);
  if (activeTopicId !== targetFolderId) return remaining;
  return [movedFile, ...remaining.filter((file) => file.id !== movedFile.id)];
}

/** A copy belongs to the destination folder, so it never appears in the source view. */
export function applyCopyToVisibleFiles(
  previous: DriveFile[],
  copiedFile: DriveFile,
  targetFolderId: number,
  activeTopicId: number | null
): DriveFile[] {
  if (activeTopicId !== targetFolderId) return previous;
  return [copiedFile, ...previous.filter((file) => file.id !== copiedFile.id)];
}
