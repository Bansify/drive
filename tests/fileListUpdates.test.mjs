/**
 * Bug 2.1 — moving or copying one file must not wipe the rest of the open folder.
 *
 * The grid shows one folder at a time. These helpers decide what stays visible,
 * so they are tested directly: a regression here means files disappear from the
 * screen even though they are still on Telegram.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function loadHelpers() {
  const out = path.join(ROOT_DIR, ".tmp-file-list-updates.mjs");
  await build({
    entryPoints: [path.join(ROOT_DIR, "src/lib/fileListUpdates.ts")],
    bundle: true,
    format: "esm",
    platform: "node",
    outfile: out,
    logLevel: "silent",
  });
  const mod = await import(`${pathToFileURL(out).href}?t=${Date.now()}`);
  fs.rmSync(out, { force: true });
  return mod;
}

const file = (id, topicId) => ({ id, topicId, name: `file-${id}`, size: 1 });

test("moving a file out of the open folder keeps every other file", async () => {
  const { applyMoveToVisibleFiles } = await loadHelpers();

  const visible = [file(1, 10), file(2, 10), file(3, 10)];
  const moved = file(99, 20);

  // Open folder is the source (10): only the moved row leaves.
  const afterMove = applyMoveToVisibleFiles(visible, moved, 1, 20, 10);
  assert.deepEqual(
    afterMove.map((f) => f.id),
    [2, 3],
    "untouched files were dropped from the source folder"
  );
});

test("a file moved into the open folder appears at the top", async () => {
  const { applyMoveToVisibleFiles } = await loadHelpers();

  const visible = [file(5, 20), file(6, 20)];
  const moved = file(99, 20);

  const afterMove = applyMoveToVisibleFiles(visible, moved, 1, 20, 20);
  assert.deepEqual(afterMove.map((f) => f.id), [99, 5, 6]);
});

test("moving a file within the same folder replaces its row instead of duplicating it", async () => {
  const { applyMoveToVisibleFiles } = await loadHelpers();

  const visible = [file(1, 10), file(2, 10)];
  const moved = { ...file(1, 10), name: "renamed-in-place" };

  const afterMove = applyMoveToVisibleFiles(visible, moved, 1, 10, 10);
  assert.deepEqual(afterMove.map((f) => f.id), [1, 2]);
  assert.equal(afterMove.filter((f) => f.id === 1).length, 1);
});

test("a copy appears in the destination only, never in the folder being viewed", async () => {
  const { applyCopyToVisibleFiles } = await loadHelpers();

  const source = [file(1, 10), file(2, 10)];
  const copied = file(99, 20);

  const whileViewingSource = applyCopyToVisibleFiles(source, copied, 20, 10);
  assert.deepEqual(whileViewingSource.map((f) => f.id), [1, 2], "the copy leaked into the source view");

  const whileViewingTarget = applyCopyToVisibleFiles([file(5, 20)], copied, 20, 20);
  assert.deepEqual(whileViewingTarget.map((f) => f.id), [99, 5]);
});

test("an empty folder accepts a move without producing duplicates", async () => {
  const { applyMoveToVisibleFiles } = await loadHelpers();

  const moved = file(99, 30);
  const afterMove = applyMoveToVisibleFiles([], moved, 1, 30, 30);
  assert.deepEqual(afterMove.map((f) => f.id), [99]);

  const again = applyMoveToVisibleFiles(afterMove, moved, 1, 30, 30);
  assert.deepEqual(again.map((f) => f.id), [99]);
});
