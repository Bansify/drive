/**
 * Bug 2.3 — renaming a file must not strip its manifest metadata.
 *
 * The rename edits the manifest message on Telegram. Before the fix only the
 * first five arguments reached `buildManifest`, so `encrypted` (iv/salt) was
 * dropped and an E2EE file became undecryptable; `sha256`, `chunkSizes`,
 * `subPath`, `tags`, `deletedAt` and `originalTopicId` were lost too.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function loadHelper() {
  const out = path.join(ROOT_DIR, ".tmp-rename-manifest.mjs");
  await build({
    entryPoints: [path.join(ROOT_DIR, "src/lib/renameManifest.ts")],
    bundle: true,
    format: "esm",
    platform: "node",
    outfile: out,
    logLevel: "silent",
  });
  const mod = await import(`${pathToFileURL(out).href}?t=${Date.now()}`);
  fs.rmSync(out, { force: true });
  return mod.buildRenamedManifest;
}

const fullManifest = {
  type: "segmented_file",
  fileName: "original.pdf",
  fileSize: 12345,
  chunks: [11, 12, 13],
  chunkSize: 52428800,
  chunkSizes: [5000000, 5000000, 2345],
  sha256: "a".repeat(64),
  thumb: 99,
  subPath: "docs/2026",
  tags: ["tax", "important"],
  deletedAt: 1765000000000,
  originalTopicId: 7,
  encrypted: { iv: "aXY=", salt: "c2FsdA==", algorithm: "AES-GCM" },
};

test("a rename keeps every optional manifest field", async () => {
  const buildRenamedManifest = await loadHelper();
  const parsed = JSON.parse(buildRenamedManifest("renamed.pdf", 12345, fullManifest));

  assert.equal(parsed.fileName, "renamed.pdf");
  assert.equal(parsed.fileSize, 12345);
  assert.deepEqual(parsed.chunks, [11, 12, 13]);
  assert.equal(parsed.chunkSize, 52428800);
  assert.deepEqual(parsed.chunkSizes, [5000000, 5000000, 2345]);
  assert.equal(parsed.sha256, "a".repeat(64));
  assert.equal(parsed.thumb, 99);
  assert.equal(parsed.subPath, "docs/2026");
  assert.deepEqual(parsed.tags, ["tax", "important"]);
  assert.equal(parsed.deletedAt, 1765000000000);
  assert.equal(parsed.originalTopicId, 7);
  assert.deepEqual(parsed.encrypted, { iv: "aXY=", salt: "c2FsdA==", algorithm: "AES-GCM" });
});

test("an encrypted file stays decryptable after a rename", async () => {
  const buildRenamedManifest = await loadHelper();
  const parsed = JSON.parse(buildRenamedManifest("secret.txt", 10, {
    type: "segmented_file",
    fileName: "secret.txt",
    fileSize: 10,
    chunks: [1],
    encrypted: { iv: "aXY=", salt: "c2FsdA==" },
  }));

  assert.ok(parsed.encrypted, "the encrypted block was dropped");
  assert.equal(parsed.encrypted.iv, "aXY=");
  assert.equal(parsed.encrypted.salt, "c2FsdA==");
});

test("a plain file gains no fields it never had", async () => {
  const buildRenamedManifest = await loadHelper();
  const parsed = JSON.parse(buildRenamedManifest("plain.txt", 5, {
    type: "segmented_file",
    fileName: "plain.txt",
    fileSize: 5,
    chunks: [1, 2],
  }));

  assert.deepEqual(Object.keys(parsed).sort(), ["chunks", "fileName", "fileSize", "type"]);
  assert.equal(parsed.encrypted, undefined);
  assert.equal(parsed.sha256, undefined);
});
