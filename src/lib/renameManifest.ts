/**
 * Rebuild a file manifest with a new name.
 *
 * A rename edits the manifest message on Telegram, so everything else in it must
 * survive untouched. The old call passed only the first five arguments to
 * `buildManifest`, which silently dropped `encrypted` (iv/salt), `sha256`,
 * `chunkSizes`, `subPath`, `tags`, `deletedAt` and `originalTopicId` — renaming
 * an encrypted file therefore made it undecryptable.
 */

import { buildManifest } from "./manifest";
import type { ChunkManifest } from "../types";

/** Every optional field carried over from the existing manifest. */
export function buildRenamedManifest(
  nextName: string,
  fileSize: number,
  manifest: ChunkManifest
): string {
  return buildManifest(
    nextName,
    fileSize,
    manifest.chunks,
    manifest.thumb,
    manifest.chunkSize,
    {
      chunkSizes: manifest.chunkSizes,
      sha256: manifest.sha256,
      subPath: manifest.subPath,
      tags: manifest.tags,
      deletedAt: manifest.deletedAt,
      originalTopicId: manifest.originalTopicId,
      encrypted: manifest.encrypted,
    }
  );
}
