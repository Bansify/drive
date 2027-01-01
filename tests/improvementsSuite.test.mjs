import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { build } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "bansify-drive-tests-"));

after(() => {
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
});

async function loadTsModule(entryRelPath) {
  const entry = path.join(ROOT_DIR, entryRelPath);
  const outFile = path.join(
    TMP_DIR,
    `${entryRelPath.replace(/[^a-zA-Z0-9._-]/g, "_")}.${Date.now()}.mjs`
  );
  await build({
    entryPoints: [entry],
    bundle: true,
    outfile: outFile,
    format: "esm",
    platform: "node",
    target: "node22",
  });
  return import(pathToFileURL(outFile).href);
}

function createD1Mock(sqliteDb) {
  return {
    prepare(sql) {
      const makeBound = (params = []) => ({
        bind(...nextParams) {
          return makeBound(nextParams);
        },
        async first() {
          return sqliteDb.prepare(sql).get(...params) ?? null;
        },
        async all() {
          return { results: sqliteDb.prepare(sql).all(...params), success: true };
        },
        async run() {
          const info = sqliteDb.prepare(sql).run(...params);
          return { success: true, meta: { changes: info.changes } };
        },
      });
      return makeBound([]);
    },
  };
}

function withMockSsoFetch() {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    const cookie = new Headers(init?.headers).get("Cookie") || "";
    if (!cookie.includes("gothwad_sess_a=valid")) {
      return new Response(JSON.stringify({ authenticated: false }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({
        authenticated: true,
        user: { id: "usr_imp_01", email: "alice@bansify.com", name: "Alice" },
        accounts: [{ id: "usr_imp_01", email: "alice@bansify.com", name: "Alice", authuser: 0 }],
        activeId: "usr_imp_01",
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };
  return () => {
    globalThis.fetch = origFetch;
  };
}

describe("Bansify Drive 100-Improvements Verification Suite", async () => {
  const qrMod = await loadTsModule("src/lib/qrCode.ts");
  const cryptoChunksMod = await loadTsModule("src/lib/cryptoChunks.ts");
  const organizerMod = await loadTsModule("src/lib/driveOrganizer.ts");
  const workerMod = await loadTsModule("worker/src/index.ts");
  const worker = workerMod.default;

  test("1. Zero-dependency QR Code encoder renders valid Share & Telegram Login SVG/DataURL", () => {
    const shareUrl = "https://drive.bansify.com/?share=abc123XYZ";
    const matrix = qrMod.generateQrMatrix(shareUrl);
    assert.ok(Array.isArray(matrix) && matrix.length >= 21);
    assert.equal(matrix.length, matrix[0].length);

    const svg = qrMod.generateQrSvg("tg://login?token=AQIDBAUG");
    assert.ok(svg.startsWith("<svg xmlns="));
    assert.ok(svg.includes("viewBox="));

    const dataUrl = qrMod.generateQrDataUrl(shareUrl);
    assert.ok(dataUrl.startsWith("data:image/svg+xml;charset=utf-8,"));
  });

  test("2. Client-side AES-256-GCM chunk encryption round-trip & wrong-passphrase rejection", async () => {
    const sample = new TextEncoder().encode("Sensitive Bansify Drive archive payload v1");
    const { blob, meta } = await cryptoChunksMod.encryptChunkBlob(new Blob([sample]), "correct-horse", 0);
    assert.equal(meta.alg, "AES-GCM");
    const cipherBytes = new Uint8Array(await blob.arrayBuffer());
    assert.equal(Buffer.from(cipherBytes).toString("utf8").includes("Sensitive"), false);

    const decrypted = await cryptoChunksMod.decryptChunkBytes(cipherBytes, "correct-horse", 0, meta);
    assert.deepEqual(decrypted, sample);

    await assert.rejects(() => cryptoChunksMod.decryptChunkBytes(cipherBytes, "wrong-pass", 0, meta));
    const tampered = cipherBytes.slice();
    tampered[0] ^= 0xff;
    await assert.rejects(() => cryptoChunksMod.decryptChunkBytes(tampered, "correct-horse", 0, meta));
  });

  test("3. Search query operators, duplicate detection, storage analytics & orphan detection", () => {
    const parsed = organizerMod.parseSearchQuery("type:pdf folder:Work size:>1kb report");
    assert.deepEqual(parsed.types, ["pdf"]);
    assert.equal(parsed.folder, "work");
    assert.equal(parsed.minBytes, 1024);
    assert.equal(parsed.text, "report");

    const folderMap = new Map([[11, { id: 11, title: "Work", iconColor: 0, date: 0, messageCount: 2 }]]);
    const f1 = {
      id: 101,
      name: "Q4-Report.pdf",
      size: 4096,
      mimeType: "application/pdf",
      topicId: 11,
      date: 1700000100,
      manifest: { type: "segmented_file", fileName: "Q4-Report.pdf", fileSize: 4096, chunks: [501, 502] },
    };
    const f2 = { ...f1, id: 102, date: 1700000200 };
    assert.equal(organizerMod.matchesSearchFilter(f1, parsed, folderMap), true);
    assert.equal(
      organizerMod.matchesSearchFilter({ ...f1, size: 128 }, parsed, folderMap),
      false
    );

    const dups = organizerMod.findDuplicateFiles([f1, f2]);
    assert.equal(dups.length, 1);
    assert.equal(dups[0].reclaimableBytes, 4096);

    const breakdown = organizerMod.computeStorageBreakdown([f1, f2]);
    assert.equal(breakdown.totalBytes, 8192);
    assert.equal(breakdown.categories[0].category, "documents");

    const orphans = organizerMod.findOrphanedChunkMessageIds([
      { id: 101, text: `prefix\n${JSON.stringify(f1.manifest)}` },
      { id: 501, fileName: "Q4-Report.pdf.part000" },
      { id: 502, fileName: "Q4-Report.pdf.part001" },
      { id: 999, fileName: "Q4-Report.pdf.part002" },
    ]);
    assert.deepEqual(orphans, [999]);
  });

  test("4. Worker Share Passcode, Max Downloads (410), Share Management, Vault Optimistic Lock (409) & Size Guard (413)", async () => {
    const sqlite = new DatabaseSync(":memory:");
    const env = {
      DB: createD1Mock(sqlite),
      APP_DOMAIN: "bansify.com",
      ACCOUNTS_API_URL: "https://api.bansify.com",
      ACCOUNTS_WEB_URL: "https://accounts.bansify.com",
    };
    const restoreFetch = withMockSsoFetch();
    try {
      const authHeaders = {
        Cookie: "gothwad_sess_a=valid; gothwad_active=a",
        Origin: "https://drive.bansify.com",
        "Content-Type": "application/json",
      };

      const createRes = await worker.fetch(
        new Request("https://drive.bansify.com/api/drive/shares", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            fileName: "bundle.zip",
            sizeBytes: 1234,
            mimeType: "application/zip",
            maxDownloads: 2,
            passcode: "pin-99",
            ttlSeconds: 3600,
            file: { id: 1, name: "bundle.zip", size: 1234, manifest: { type: "segmented_file", fileName: "bundle.zip", fileSize: 1234, chunks: [10] } },
          }),
        }),
        env
      );
      assert.equal(createRes.status, 201);
      const created = await createRes.json();
      assert.ok(created.id);
      assert.equal(created.maxDownloads, 2);
      assert.equal(created.hasPassword, true);

      // List owner shares
      const listRes = await worker.fetch(
        new Request("https://drive.bansify.com/api/drive/shares", {
          headers: { Cookie: authHeaders.Cookie },
        }),
        env
      );
      assert.equal(listRes.status, 200);
      const listJson = await listRes.json();
      assert.equal(listJson.shares.length, 1);

      // Locked without passcode -> 403
      const lockedRes = await worker.fetch(
        new Request(`https://drive.bansify.com/api/drive/shares/${created.id}`),
        env
      );
      assert.equal(lockedRes.status, 403);
      const lockedJson = await lockedRes.json();
      assert.equal(lockedJson.error, "share_password_required");

      // Wrong passcode -> 403
      const wrongRes = await worker.fetch(
        new Request(`https://drive.bansify.com/api/drive/shares/${created.id}/unlock`, {
          method: "POST",
          headers: { Origin: "https://drive.bansify.com", "Content-Type": "application/json" },
          body: JSON.stringify({ passcode: "wrong" }),
        }),
        env
      );
      assert.equal(wrongRes.status, 403);

      // Right passcode #1 & #2 succeed, #3 hits 410 share_limit_reached
      for (const expectedStatus of [200, 200, 410]) {
        const res = await worker.fetch(
          new Request(`https://drive.bansify.com/api/drive/shares/${created.id}/unlock?consume=1`, {
            method: "POST",
            headers: { Origin: "https://drive.bansify.com", "Content-Type": "application/json" },
            body: JSON.stringify({ passcode: "pin-99" }),
          }),
          env
        );
        assert.equal(res.status, expectedStatus);
      }

      // PATCH share maxDownloads -> 5, then DELETE -> 200
      const patchRes = await worker.fetch(
        new Request(`https://drive.bansify.com/api/drive/shares/${created.id}`, {
          method: "PATCH",
          headers: authHeaders,
          body: JSON.stringify({ maxDownloads: 5 }),
        }),
        env
      );
      assert.equal(patchRes.status, 200);

      const delShareRes = await worker.fetch(
        new Request(`https://drive.bansify.com/api/drive/shares/${created.id}`, {
          method: "DELETE",
          headers: authHeaders,
        }),
        env
      );
      assert.equal(delShareRes.status, 200);

      const missingRes = await worker.fetch(
        new Request(`https://drive.bansify.com/api/drive/shares/${created.id}`),
        env
      );
      assert.equal(missingRes.status, 404);

      // Vault optimistic concurrency (409) & oversized body (413)
      const save1 = await worker.fetch(
        new Request("https://drive.bansify.com/api/drive/vault", {
          method: "PUT",
          headers: authHeaders,
          body: JSON.stringify({ tgSession: "sess_abc_1234567890", topics: [] }),
        }),
        env
      );
      assert.equal(save1.status, 200);

      const saveConflict = await worker.fetch(
        new Request("https://drive.bansify.com/api/drive/vault", {
          method: "PUT",
          headers: authHeaders,
          body: JSON.stringify({
            tgSession: "sess_abc_1234567890",
            expectedUpdatedAt: "2000-01-01T00:00:00.000Z",
          }),
        }),
        env
      );
      assert.equal(saveConflict.status, 409);

      const hugeBody = JSON.stringify({ tgSession: "x".repeat(300 * 1024) });
      const hugeRes = await worker.fetch(
        new Request("https://drive.bansify.com/api/drive/vault", {
          method: "PUT",
          headers: authHeaders,
          body: hugeBody,
        }),
        env
      );
      assert.equal(hugeRes.status, 413);
    } finally {
      restoreFetch();
    }
  });

  test("5. Hardened CSP headers, Web Share Target manifest, CI workflow & zero external QR requests", () => {
    const headers = fs.readFileSync(path.join(ROOT_DIR, "public/_headers"), "utf8");
    assert.ok(headers.includes("frame-ancestors 'self' https://*.bansify.com"));
    assert.equal(headers.includes("X-Frame-Options: DENY"), false);
    assert.ok(headers.includes("Content-Security-Policy:"));
    assert.equal(headers.includes("'unsafe-eval'"), false);

    const css = fs.readFileSync(path.join(ROOT_DIR, "src/index.css"), "utf8");
    assert.equal(css.includes("[data-embed='true']"), false);
    const embedMod = fs.readFileSync(path.join(ROOT_DIR, "src/lib/embedMode.ts"), "utf8");
    assert.equal(embedMod.includes("dataset.embed = 'true'"), false);

    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "public/manifest.json"), "utf8"));
    assert.ok(manifest.share_target);

    const ci = fs.readFileSync(path.join(ROOT_DIR, ".github/workflows/ci.yml"), "utf8");
    assert.ok(ci.includes("npm test"));
    assert.ok(ci.includes("npm run lint"));
    assert.ok(ci.includes("npm run build"));

    const sw = fs.readFileSync(path.join(ROOT_DIR, "public/sw.js"), "utf8");
    assert.ok(sw.includes("Access-Control-Allow-Origin"));
    assert.ok(sw.includes("206"));

    const shareModal = fs.readFileSync(path.join(ROOT_DIR, "src/components/drive/ShareModal.tsx"), "utf8");
    assert.equal(shareModal.includes("qrserver.com"), false);
  });
});
